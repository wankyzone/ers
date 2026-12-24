import test from "node:test";
import assert from "node:assert/strict";

import {
  clearAdminMfaSession,
  completeAdminMfaChallenge,
  completeAdminMfaEnrollment,
  createTotpEnrollmentChallenge,
  createVerifiedTotpChallenge,
  establishAdminMfaPage,
  retryTotpChallenge,
} from "./admin-mfa-page-flow.mjs";

test("MFA page requires an authenticated administrator before continuing", async () => {
  const calls = [];
  const result = await establishAdminMfaPage({
    getSession: async () => ({ access_token: "test-token" }),
    setAuthToken: (token) => calls.push(["token", token]),
    verifyAdmin: async (token) => {
      calls.push(["verify", token]);
      return { success: true, data: { role: "super_admin" } };
    },
    signOut: async () => calls.push(["signOut"]),
  });

  assert.equal(result.kind, "authorized");
  assert.deepEqual(calls, [
    ["token", "test-token"],
    ["verify", "test-token"],
  ]);
});

test("missing and non-admin MFA page sessions redirect and clean up", async () => {
  const clearedTokens = [];
  const absent = await establishAdminMfaPage({
    getSession: async () => null,
    setAuthToken: (token) => clearedTokens.push(token),
    verifyAdmin: async () => assert.fail("must not verify missing session"),
    signOut: async () => assert.fail("no session to sign out"),
  });
  assert.deepEqual(absent, { kind: "redirect", route: "/login" });

  let signOutCount = 0;
  const denied = await establishAdminMfaPage({
    getSession: async () => ({ access_token: "client-token" }),
    setAuthToken: (token) => clearedTokens.push(token),
    verifyAdmin: async () => ({
      success: true,
      data: { role: "client" },
    }),
    signOut: async () => {
      signOutCount += 1;
    },
  });
  assert.deepEqual(denied, { kind: "redirect", route: "/unauthorized" });
  assert.equal(signOutCount, 1);
  assert.deepEqual(clearedTokens, [null, "client-token", null]);
});

test("stale MFA session cleanup does not clear a newer token or sign out", async () => {
  const calls = [];
  const cleared = await clearAdminMfaSession({
    setAuthToken: (token) => calls.push(["token", token]),
    signOut: async () => calls.push(["signOut"]),
    isCurrent: () => false,
  });

  assert.equal(cleared, false);
  assert.deepEqual(calls, []);
});

test("identity cleanup does not redirect after its effect becomes stale", async () => {
  let current = true;
  const calls = [];
  const resultPromise = establishAdminMfaPage({
    getSession: async () => ({ access_token: "client-token" }),
    setAuthToken: (token) => calls.push(["token", token]),
    verifyAdmin: async () => ({
      success: true,
      data: { role: "client" },
    }),
    signOut: async () => {
      await Promise.resolve();
      current = false;
      calls.push(["signOut"]);
    },
    isCurrent: () => current,
  });

  assert.deepEqual(await resultPromise, { kind: "stale" });
  assert.deepEqual(calls, [
    ["token", "client-token"],
    ["token", null],
    ["signOut"],
  ]);
});

test("existing unverified factor is reused rather than creating duplicate factors", async () => {
  let enrollCount = 0;
  let challengedFactor;
  const result = await createTotpEnrollmentChallenge({
    listFactors: async () => ({
      data: {
        totp: [{ id: "pending-factor", status: "unverified" }],
      },
    }),
    enroll: async () => {
      enrollCount += 1;
      return { data: { id: "duplicate-factor", totp: {} } };
    },
    challenge: async (factorId) => {
      challengedFactor = factorId;
      return { data: { id: "challenge-1" } };
    },
  });

  assert.equal(result.kind, "ready");
  assert.equal(result.factorId, "pending-factor");
  assert.equal(result.secret, null);
  assert.equal(enrollCount, 0);
  assert.equal(challengedFactor, "pending-factor");
});

test("challenge creation failure keeps fresh factor data available for retry", async () => {
  let enrollCount = 0;
  const result = await createTotpEnrollmentChallenge({
    listFactors: async () => ({ data: { totp: [] } }),
    enroll: async () => {
      enrollCount += 1;
      return {
        data: {
          id: "new-factor",
          totp: {
            qr_code: "data:image/svg+xml,test",
            secret: "in-memory-only",
          },
        },
      };
    },
    challenge: async () => ({ error: new Error("temporary network failure") }),
  });

  assert.equal(result.kind, "challenge-failed");
  assert.equal(result.factorId, "new-factor");
  assert.equal(result.secret, "in-memory-only");
  assert.equal(enrollCount, 1);

  const challengeId = await retryTotpChallenge(async (factorId) => {
    assert.equal(factorId, "new-factor");
    return { data: { id: "retry-challenge" } };
  }, result.factorId);
  assert.equal(challengeId, "retry-challenge");
  assert.equal(enrollCount, 1);
});

test("verified factor challenge is single-path and missing verified factor routes to enrollment", async () => {
  let challengeCount = 0;
  const result = await createVerifiedTotpChallenge({
    listFactors: async () => ({
      data: { totp: [{ id: "verified", status: "verified" }] },
    }),
    challenge: async (factorId) => {
      challengeCount += 1;
      assert.equal(factorId, "verified");
      return { data: { id: "challenge" } };
    },
  });
  assert.deepEqual(result, {
    kind: "ready",
    factorId: "verified",
    challengeId: "challenge",
  });
  assert.equal(challengeCount, 1);

  const missing = await createVerifiedTotpChallenge({
    listFactors: async () => ({
      data: { totp: [{ id: "pending", status: "unverified" }] },
    }),
    challenge: async () => assert.fail("must not challenge pending factor"),
  });
  assert.deepEqual(missing, { kind: "enroll" });
});

test("challenge completion verifies session and admin identity before code, then installs refreshed token before AAL2 navigation", async () => {
  const calls = [];
  let sessionReads = 0;
  const result = await completeAdminMfaChallenge({
    getSession: async () => {
      sessionReads += 1;
      const access_token =
        sessionReads === 1 ? "aal1-token" : "refreshed-aal2-token";
      calls.push(["session", access_token]);
      return { access_token };
    },
    setAuthToken: (token) => calls.push(["api-token", token]),
    verifyAdmin: async (token) => {
      calls.push(["admin-me", token]);
      return { success: true, data: { role: "admin" } };
    },
    signOut: async () => calls.push(["signOut"]),
    verifyCode: async () => {
      calls.push(["verify-code"]);
      return { error: null };
    },
    getAssurance: async (token) => {
      calls.push(["assurance", token]);
      return { data: { currentLevel: "aal2" }, error: null };
    },
    navigate: () => calls.push(["navigate"]),
  });

  assert.deepEqual(result, {
    kind: "complete",
    accessToken: "refreshed-aal2-token",
  });
  assert.deepEqual(calls, [
    ["session", "aal1-token"],
    ["api-token", "aal1-token"],
    ["admin-me", "aal1-token"],
    ["verify-code"],
    ["session", "refreshed-aal2-token"],
    ["api-token", "refreshed-aal2-token"],
    ["assurance", "refreshed-aal2-token"],
    ["navigate"],
  ]);
});

test("challenge completion redirects missing sessions and never verifies a code", async () => {
  let verificationCount = 0;
  const result = await completeAdminMfaChallenge({
    getSession: async () => null,
    setAuthToken: () => {},
    verifyAdmin: async () => assert.fail("must not verify missing session"),
    signOut: async () => {},
    verifyCode: async () => {
      verificationCount += 1;
      return {};
    },
    getAssurance: async () => assert.fail("must not check assurance"),
    navigate: () => assert.fail("must not navigate"),
  });

  assert.deepEqual(result, { kind: "redirect", route: "/login" });
  assert.equal(verificationCount, 0);
});

test("stale challenge verification 401 responses do not clear or sign out", async (t) => {
  for (const behavior of ["throw", "return"]) {
    await t.test(behavior, async () => {
      let current = true;
      const calls = [];
      const result = await completeAdminMfaChallenge({
        getSession: async () => ({ access_token: "aal1-token" }),
        setAuthToken: (token) => calls.push(["token", token]),
        verifyAdmin: async () => ({
          success: true,
          data: { role: "admin" },
        }),
        signOut: async () => calls.push(["signOut"]),
        verifyCode: async () => {
          current = false;
          if (behavior === "throw") {
            throw Object.assign(new Error("expired"), { status: 401 });
          }
          return {
            error: Object.assign(new Error("expired"), { status: 401 }),
          };
        },
        getAssurance: async () => assert.fail("must not check assurance"),
        navigate: () => calls.push(["navigate"]),
        isCurrent: () => current,
      });

      assert.deepEqual(result, { kind: "stale" });
      assert.deepEqual(calls, [["token", "aal1-token"]]);
    });
  }
});

test("current challenge verification 401 still clears token and signs out", async (t) => {
  for (const behavior of ["throw", "return"]) {
    await t.test(behavior, async () => {
      const calls = [];
      const result = await completeAdminMfaChallenge({
        getSession: async () => ({ access_token: "aal1-token" }),
        setAuthToken: (token) => calls.push(["token", token]),
        verifyAdmin: async () => ({
          success: true,
          data: { role: "admin" },
        }),
        signOut: async () => calls.push(["signOut"]),
        verifyCode: async () => {
          if (behavior === "throw") {
            throw Object.assign(new Error("expired"), { status: 401 });
          }
          return {
            error: Object.assign(new Error("expired"), { status: 401 }),
          };
        },
        getAssurance: async () => assert.fail("must not check assurance"),
        navigate: () => assert.fail("must not navigate"),
      });

      assert.deepEqual(result, { kind: "redirect", route: "/login" });
      assert.deepEqual(calls, [
        ["token", "aal1-token"],
        ["token", null],
        ["signOut"],
      ]);
    });
  }
});

test("challenge completion does not navigate unless assurance is AAL2", async () => {
  const calls = [];
  const result = await completeAdminMfaChallenge({
    getSession: async () => ({ access_token: "aal1-token" }),
    setAuthToken: (token) => calls.push(["token", token]),
    verifyAdmin: async () => ({
      success: true,
      data: { role: "super_admin" },
    }),
    signOut: async () => {},
    verifyCode: async () => ({}),
    getAssurance: async () => ({
      data: { currentLevel: "aal1" },
      error: null,
    }),
    navigate: () => calls.push(["navigate"]),
  });

  assert.deepEqual(result, { kind: "assurance-failed" });
  assert.deepEqual(calls, [
    ["token", "aal1-token"],
    ["token", "aal1-token"],
  ]);
});

test("stale challenge completion cannot update auth or navigate", async () => {
  let verificationCount = 0;
  let current = true;
  const calls = [];
  const resultPromise = completeAdminMfaChallenge({
    getSession: async () => ({ access_token: "aal1-token" }),
    setAuthToken: (token) => calls.push(["token", token]),
    verifyAdmin: async () => ({
      success: true,
      data: { role: "admin" },
    }),
    signOut: async () => {},
    verifyCode: async () => {
      verificationCount += 1;
      current = false;
      return {};
    },
    getAssurance: async () => assert.fail("stale work must stop"),
    navigate: () => calls.push(["navigate"]),
    isCurrent: () => current,
  });

  assert.deepEqual(await resultPromise, { kind: "stale" });
  assert.equal(verificationCount, 1);
  assert.equal(calls.some(([kind]) => kind === "navigate"), false);
});

test("successful enrollment followed by assurance failure recovers to verified-factor challenge", async () => {
  const calls = [];
  let sessionReads = 0;
  const result = await completeAdminMfaEnrollment({
    verifyCode: async () => {
      calls.push("verify");
      return { error: null };
    },
    getSession: async () => {
      sessionReads += 1;
      calls.push(`session-${sessionReads}`);
      return { access_token: "current-token" };
    },
    setAuthToken: (token) => calls.push(`token-${token}`),
    getAssurance: async () => {
      calls.push("assurance-failed");
      return { data: null, error: new Error("temporary network failure") };
    },
    listFactors: async () => {
      calls.push("list-factors");
      return {
        data: { totp: [{ id: "factor-1", status: "verified" }] },
        error: null,
      };
    },
    navigate: () => calls.push("dashboard"),
  });

  assert.deepEqual(result, { kind: "recovery-required" });
  assert.equal(sessionReads, 2);
  assert.deepEqual(calls, [
    "verify",
    "session-1",
    "token-current-token",
    "assurance-failed",
    "session-2",
    "token-current-token",
    "list-factors",
  ]);
  assert.equal(calls.includes("dashboard"), false);
});

test("verified enrollment recovery does not repeat verification or reuse a challenge", async () => {
  let verificationCount = 0;
  let challengeCount = 0;
  const result = await completeAdminMfaEnrollment({
    verifyCode: async () => {
      verificationCount += 1;
      return {};
    },
    getSession: async () => null,
    setAuthToken: () => {},
    getAssurance: async () => assert.fail("no session for assurance"),
    listFactors: async () => ({
      data: { totp: [{ id: "factor-1", status: "verified" }] },
    }),
    navigate: () => assert.fail("must route to verified-factor recovery"),
  });

  if (result.kind === "recovery-required") {
    const challenge = await createVerifiedTotpChallenge({
      listFactors: async () => ({
        data: { totp: [{ id: "factor-1", status: "verified" }] },
      }),
      challenge: async (factorId) => {
        challengeCount += 1;
        assert.equal(factorId, "factor-1");
        return { data: { id: "fresh-challenge" } };
      },
    });
    assert.deepEqual(challenge, {
      kind: "ready",
      factorId: "factor-1",
      challengeId: "fresh-challenge",
    });
  }

  assert.equal(result.kind, "recovery-required");
  assert.equal(verificationCount, 1);
  assert.equal(challengeCount, 1);
});

test("enrollment recovery cannot navigate without AAL2", async () => {
  const calls = [];
  const result = await completeAdminMfaEnrollment({
    verifyCode: async () => ({}),
    getSession: async () => ({ access_token: "aal1-token" }),
    setAuthToken: (token) => calls.push(["token", token]),
    getAssurance: async () => ({
      data: { currentLevel: "aal1" },
      error: null,
    }),
    listFactors: async () => ({
      data: { totp: [{ id: "factor-1", status: "verified" }] },
    }),
    navigate: () => calls.push(["dashboard"]),
  });

  assert.deepEqual(result, { kind: "recovery-required" });
  assert.equal(calls.some(([kind]) => kind === "dashboard"), false);
});
