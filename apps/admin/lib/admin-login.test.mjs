import test from "node:test";
import assert from "node:assert/strict";

import { submitAdminLogin } from "./admin-login.mjs";

function createHarness(overrides = {}) {
  const calls = [];
  const state = { submitting: false, error: null, token: null };
  const dependencies = {
    authenticate: async () => ({ access_token: "test-access-token" }),
    verifyAdminIdentity: async () => ({
      success: true,
      data: { role: "admin" },
    }),
    getMfaRoute: async () => "/mfa/enroll",
    setAuthToken: (token) => {
      state.token = token;
      calls.push(["token", token]);
    },
    signOut: async () => {
      calls.push(["signOut"]);
    },
    navigate: (route) => calls.push(["navigate", route]),
    setError: (error) => {
      state.error = error;
      calls.push(["error", error]);
    },
    setIsSubmitting: (value) => {
      state.submitting = value;
      calls.push(["submitting", value]);
    },
    ...overrides,
  };
  return { calls, state, dependencies };
}

test("admin authorization failure clears the API token and signs out before showing the error", async () => {
  const harness = createHarness({
    verifyAdminIdentity: async () => ({
      success: true,
      data: { role: "runner" },
    }),
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.token, null);
  assert.equal(harness.state.submitting, false);
  assert.match(harness.state.error, /not authorized/);
  const clearedTokenIndex = harness.calls.findIndex(
    ([kind, token]) => kind === "token" && token === null,
  );
  const signOutIndex = harness.calls.findIndex(([kind]) => kind === "signOut");
  const authorizationErrorIndex = harness.calls.findIndex(
    ([kind, error]) => kind === "error" && error !== null,
  );
  assert.ok(clearedTokenIndex < signOutIndex);
  assert.ok(signOutIndex < authorizationErrorIndex);
  assert.equal(
    harness.calls.some(([kind]) => kind === "navigate"),
    false,
  );
});

test("unsuccessful admin identity response also clears and signs out", async () => {
  const harness = createHarness({
    verifyAdminIdentity: async () => ({ success: false }),
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.token, null);
  assert.equal(
    harness.calls.findIndex(([kind]) => kind === "signOut") <
      harness.calls.findIndex(
        ([kind, error]) => kind === "error" && error !== null,
      ),
    true,
  );
});

test("HTTP authorization failure clears and signs out before showing authorization error", async () => {
  const harness = createHarness({
    verifyAdminIdentity: async () => {
      const error = new Error("forbidden");
      error.status = 403;
      throw error;
    },
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.token, null);
  assert.equal(harness.state.submitting, false);
  assert.match(harness.state.error, /not authorized/);
  assert.equal(
    harness.calls.findIndex(([kind]) => kind === "signOut") <
      harness.calls.findIndex(
        ([kind, error]) => kind === "error" && error !== null,
      ),
    true,
  );
});

test("unexpected sign-in failure always releases the loading state", async () => {
  const harness = createHarness({
    authenticate: async () => {
      throw new Error("private sign-in detail");
    },
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.submitting, false);
  assert.equal(
    harness.state.error,
    "Unable to sign in or verify administrator access. Please try again.",
  );
  assert.doesNotMatch(
    harness.state.error,
    /private sign-in detail|test-access-token/,
  );
});

test("post-sign-in MFA failure clears the session and releases the loading state", async () => {
  const harness = createHarness({
    getMfaRoute: async () => {
      throw new Error("private MFA detail");
    },
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.token, null);
  assert.equal(harness.state.submitting, false);
  assert.equal(harness.calls.filter(([kind]) => kind === "signOut").length, 1);
});

test("unauthorized session sign-out failure is reported without retrying cleanup", async () => {
  let signOutCalls = 0;
  const harness = createHarness({
    verifyAdminIdentity: async () => ({ success: false }),
    signOut: async () => {
      signOutCalls += 1;
      throw new Error("sign-out failed");
    },
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(signOutCalls, 1);
  assert.equal(harness.state.token, null);
  assert.equal(harness.state.submitting, false);
  assert.match(harness.state.error, /session could not be ended/);
});

test("Supabase sign-out error responses are treated as cleanup failures", async () => {
  const harness = createHarness({
    verifyAdminIdentity: async () => ({ success: false }),
    signOut: async () => ({ error: new Error("sign-out rejected") }),
  });

  await submitAdminLogin(harness.dependencies);

  assert.equal(harness.state.token, null);
  assert.equal(harness.state.submitting, false);
  assert.match(harness.state.error, /session could not be ended/);
});
