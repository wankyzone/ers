import test from "node:test";
import assert from "node:assert/strict";

import { verifyAdminProviderIdentity } from "./admin-provider-identity.mjs";

test("provider rejects AAL2 customer and runner identities", async (t) => {
  for (const role of ["client", "runner"]) {
    await t.test(role, async () => {
      const calls = [];
      const result = await verifyAdminProviderIdentity({
        verify: async () => ({
          success: true,
          data: { role, aal: "aal2" },
        }),
        isCurrent: () => true,
        setAuthToken: (token) => calls.push(["token", token]),
        signOut: async (token) => calls.push(["signOut", token]),
        sessionToken: "unauthorized-token",
        onFailure: (route) => calls.push(["failure", route]),
      });

      assert.deepEqual(result, {
        ok: false,
        redirectTo: "/unauthorized",
        signOutFailed: false,
      });
      assert.deepEqual(calls, [
        ["failure", "/unauthorized"],
        ["token", null],
        ["signOut", "unauthorized-token"],
      ]);
    });
  }
});

test("provider reports sign-out failure but still clears API token", async () => {
  const calls = [];
  const result = await verifyAdminProviderIdentity({
    verify: async () => {
      const error = new Error("forbidden");
      error.status = 403;
      throw error;
    },
    isCurrent: () => true,
    setAuthToken: (token) => calls.push(["token", token]),
    signOut: async (_token) => {
      throw new Error("signout failed");
    },
    sessionToken: "unauthorized-token",
  });

  assert.equal(result.redirectTo, "/unauthorized");
  assert.equal(result.signOutFailed, true);
  assert.deepEqual(calls, [["token", null]]);
});

test("provider recognizes a Supabase sign-out error response", async () => {
  const calls = [];
  const result = await verifyAdminProviderIdentity({
    verify: async () => ({ success: false }),
    isCurrent: () => true,
    setAuthToken: (token) => calls.push(["token", token]),
    signOut: async () => ({ error: new Error("signout rejected") }),
    sessionToken: "unauthorized-token",
  });

  assert.equal(result.signOutFailed, true);
  assert.equal(result.redirectTo, "/login");
  assert.deepEqual(calls, [["token", null]]);
});

test("stale provider verification does not clean up a newer session", async () => {
  const calls = [];
  const result = await verifyAdminProviderIdentity({
    verify: async () => ({ success: false }),
    isCurrent: () => false,
    setAuthToken: (token) => calls.push(["token", token]),
    signOut: async () => calls.push(["signOut"]),
    sessionToken: "old-token",
  });

  assert.deepEqual(result, { stale: true });
  assert.deepEqual(calls, []);
});

test("session changes before cleanup begins prevent stale token clearing and sign-out", async () => {
  let current = true;
  const calls = [];
  const resultPromise = verifyAdminProviderIdentity({
    verify: async () => {
      await Promise.resolve();
      current = false;
      return { success: false };
    },
    isCurrent: () => current,
    setAuthToken: (token) => calls.push(["token", token]),
    signOut: async (token) => calls.push(["signOut", token]),
    sessionToken: "old-token",
  });

  assert.deepEqual(await resultPromise, { stale: true });
  assert.deepEqual(calls, []);
});

test("provider suppresses a stale result after asynchronous sign-out", async () => {
  let current = true;
  let token = "old-token";
  let finishSignOut;
  const calls = [];
  const resultPromise = verifyAdminProviderIdentity({
    verify: async () => ({ success: false }),
    isCurrent: () => current,
    setAuthToken: (nextToken) => {
      token = nextToken;
      calls.push(["token", nextToken]);
    },
    signOut: async (token) => {
      calls.push(["signOut-start", token]);
      await new Promise((resolve) => {
        finishSignOut = resolve;
      });
      calls.push(["signOut", token]);
    },
    sessionToken: "old-token",
    onFailure: (route) => calls.push(["failure", route]),
  });

  await Promise.resolve();
  current = false;
  token = "new-token";
  calls.push(["token", token]);
  finishSignOut();

  assert.deepEqual(await resultPromise, { stale: true });
  assert.deepEqual(calls, [
    ["failure", "/login"],
    ["token", null],
    ["signOut-start", "old-token"],
    ["token", "new-token"],
    ["signOut", "old-token"],
  ]);
  assert.equal(token, "new-token");
});
