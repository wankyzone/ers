import test from "node:test";
import assert from "node:assert/strict";

import {
  approveKyc,
  rejectKyc,
  submitKyc,
} from "../services/kycWorkflow.js";
import { resolveAccountCapabilities } from "../modules/protect/accountCapabilities.js";
import { authorize } from "../modules/protect/authorize.js";

const payload = {
  full_name: "Lifecycle Applicant",
  phone: "+234 801 234 5678",
  bvn: "12345678901",
  bank_code: "12345678901",
  account_number: "0123456789",
  account_name: "Lifecycle Applicant",
};

function authorizationResult(role, user) {
  const response = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  let nextCalled = false;
  authorize(role)({ user }, response, () => {
    nextCalled = true;
  });
  return { response, nextCalled };
}

test("mocked approval lifecycle preserves identity, wallet, errands, and customer access", async () => {
  const operations = [];
  const state = {
    profile: {
      id: "applicant-id",
      role: "client",
      verified: false,
      email: "applicant@example.test",
      full_name: "Lifecycle Applicant",
    },
    wallet: { user_id: "applicant-id", balance: 25000, available_balance: 25000 },
    errands: [{ id: "historical-errand", client_id: "applicant-id", status: "confirmed" }],
    runner: null,
    kyc: {
      id: "kyc-id",
      user_id: "applicant-id",
      status: "pending",
      nin_document_url: "private/applicant/nin.jpg",
      proof_of_address_url: null,
      selfie_url: null,
    },
  };

  const db = {
    from() { return this; },
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      return { data: state.kyc, error: null };
    },
    async rpc(name, args) {
      operations.push([name, args]);
      if (name === "submit_runner_kyc_atomic") {
        return { data: { id: "kyc-id", user_id: args.p_user_id, status: "pending" }, error: null };
      }
      if (name === "approve_runner_kyc_atomic") {
        state.runner = { id: "applicant-id", is_available: false };
        state.profile.verified = true;
        state.kyc.status = "approved";
        return { data: { id: "kyc-id", status: "approved" }, error: null };
      }
      throw new Error(`Unexpected RPC: ${name}`);
    },
  };

  const submitted = await submitKyc(db, "applicant-id", payload);
  assert.equal(submitted.success, true);
  assert.equal(state.profile.role, "client");
  assert.equal(state.profile.verified, false);

  const before = resolveAccountCapabilities(state.profile, state.runner, state.kyc);
  assert.deepEqual(before, { customer: true, runner: false });
  assert.equal(authorizationResult("client", { id: "applicant-id", capabilities: before }).nextCalled, true);
  assert.equal(authorizationResult("runner", { id: "applicant-id", capabilities: before }).response.statusCode, 403);

  const approved = await approveKyc(db, "kyc-id", async () => ({
    success: true,
    data: { nin: "signed-nin", proofOfAddress: null, selfie: null },
  }));
  assert.equal(approved.success, true);

  const after = resolveAccountCapabilities(state.profile, state.runner, state.kyc);
  assert.deepEqual(after, { customer: true, runner: true });
  assert.equal(state.profile.id, "applicant-id");
  assert.equal(state.profile.email, "applicant@example.test");
  assert.equal(state.profile.full_name, "Lifecycle Applicant");
  assert.deepEqual(state.wallet, { user_id: "applicant-id", balance: 25000, available_balance: 25000 });
  assert.equal(state.errands[0].status, "confirmed");
  assert.equal(state.errands[0].client_id, "applicant-id");
  assert.equal(authorizationResult("client", { id: "applicant-id", capabilities: after }).nextCalled, true);
  assert.equal(authorizationResult("runner", { id: "applicant-id", capabilities: after }).nextCalled, true);

  assert.equal(operations.some(([name]) => name === "approve_runner_kyc_atomic"), true);
});

test("mocked approval RPC failure leaves profile, wallet, errand history, and KYC unchanged", async () => {
  const state = {
    profile: { id: "applicant-id", role: "client", verified: false },
    wallet: { available_balance: 9000 },
    errands: [{ id: "errand-1", client_id: "applicant-id", status: "confirmed" }],
    runner: null,
    kyc: { id: "kyc-id", status: "pending", nin_document_url: "private/nin.jpg" },
  };
  const db = {
    from() { return this; },
    select() { return this; },
    eq() { return this; },
    async maybeSingle() {
      return { data: state.kyc, error: null };
    },
    async rpc() {
      throw new Error("approval transaction failed");
    },
  };

  await assert.rejects(
    () => approveKyc(db, "kyc-id", async () => ({
      success: true,
      data: { nin: "signed-nin", proofOfAddress: null, selfie: null },
    })),
    /approval transaction failed/
  );
  assert.deepEqual(state.profile, { id: "applicant-id", role: "client", verified: false });
  assert.deepEqual(state.wallet, { available_balance: 9000 });
  assert.deepEqual(state.errands, [{ id: "errand-1", client_id: "applicant-id", status: "confirmed" }]);
  assert.equal(state.kyc.status, "pending");
  assert.equal(state.runner, null);
});

test("mocked rejection blocks runner capability and preserves customer capability", async () => {
  const db = {
    async rpc(name, args) {
      assert.equal(name, "reject_runner_kyc_atomic");
      assert.deepEqual(args, {
        p_kyc_id: "kyc-id",
        p_reason: "Document is unreadable",
      });
      return {
        data: { id: "kyc-id", status: "rejected", rejection_reason: args.p_reason },
        error: null,
      };
    },
  };

  const result = await rejectKyc(db, "kyc-id", "Document is unreadable");
  assert.equal(result.success, true);

  const capabilities = resolveAccountCapabilities(
    { id: "applicant-id", role: "client", verified: false },
    null,
    { status: "rejected" }
  );
  assert.deepEqual(capabilities, { customer: true, runner: false });
  assert.equal(authorizationResult("client", { id: "applicant-id", capabilities }).nextCalled, true);
  assert.equal(authorizationResult("runner", { id: "applicant-id", capabilities }).response.statusCode, 403);
});

