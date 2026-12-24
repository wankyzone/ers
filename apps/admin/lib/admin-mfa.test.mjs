import test from "node:test";
import assert from "node:assert/strict";

import { getAdminMfaState } from "./admin-mfa.mjs";

test("administrator without verified TOTP is sent to enrollment", () => {
  const state = getAdminMfaState(
    { totp: [{ id: "1", status: "unverified" }] },
    { currentLevel: "aal1" },
  );
  assert.equal(state.route, "/mfa/enroll");
});

test("administrator with verified TOTP at AAL1 is sent to challenge", () => {
  const state = getAdminMfaState(
    { totp: [{ id: "verified-1", status: "verified" }] },
    { currentLevel: "aal1" },
  );
  assert.equal(state.route, "/mfa/challenge");
  assert.equal(state.verifiedFactor.id, "verified-1");
});

test("administrator at AAL2 continues to dashboard", () => {
  const state = getAdminMfaState(
    { totp: [{ id: "verified-1", status: "verified" }] },
    { currentLevel: "aal2" },
  );
  assert.equal(state.route, "/dashboard");
});

test("missing assurance level is not treated as AAL2", () => {
  const state = getAdminMfaState(
    { totp: [{ id: "verified-1", status: "verified" }] },
    { currentLevel: null },
  );
  assert.equal(state.route, "/mfa/challenge");
});
