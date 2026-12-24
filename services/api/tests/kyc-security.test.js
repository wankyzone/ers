import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { authorizeAdmin } from "../modules/protect/authorize.js";
import { approveKyc, rejectKyc, submitKyc } from "../services/kycWorkflow.js";
import { parseKycPayload } from "../services/kycValidation.js";

const validPayload = {
  full_name: "Alex Runner",
  phone: "+234 801 234 5678",
  bvn: "12345678901",
  bank_code: "12345678901",
  account_number: "0123456789",
  account_name: "Alex Runner",
};

test("accepts the canonical KYC payload and rejects missing or privileged fields", () => {
  assert.deepEqual(parseKycPayload(validPayload), {
    success: true,
    data: validPayload,
  });
  assert.equal(
    parseKycPayload({ ...validPayload, bvn: "1234" }).success,
    false,
  );
  assert.equal(
    parseKycPayload({ ...validPayload, role: "runner" }).success,
    false,
  );
  assert.equal(
    parseKycPayload({ ...validPayload, user_id: "another-user" }).success,
    false,
  );
});

test("validates NIN, BVN, and account number formats without echoing submitted values", () => {
  assert.equal(parseKycPayload(validPayload).success, true);
  for (const field of ["bank_code", "bvn"]) {
    for (const value of ["1234567890", "123456789012", "12345A78901"]) {
      const result = parseKycPayload({ ...validPayload, [field]: value });
      assert.equal(result.success, false);
      assert.doesNotMatch(result.message, new RegExp(value));
    }
  }

  for (const value of ["123456789", "12345678901", "12345A789"]) {
    const result = parseKycPayload({
      ...validPayload,
      account_number: value,
    });
    assert.equal(result.success, false);
    assert.doesNotMatch(result.message, new RegExp(value));
  }
});

test("KYC submission creates a pending application without changing profile privileges", async () => {
  const operations = [];
  const db = {
    async rpc(name, args) {
      operations.push([name, args]);
      return {
        data: { user_id: args.p_user_id, ...validPayload, status: "pending" },
        error: null,
      };
    },
  };

  const result = await submitKyc(db, "applicant-id", validPayload);

  assert.equal(result.success, true);
  assert.equal(result.data.status, "pending");
  assert.equal("bvn" in result.data, false);
  assert.equal("account_number" in result.data, false);
  assert.deepEqual(operations, [
    [
      "submit_runner_kyc_atomic",
      {
        p_user_id: "applicant-id",
        p_full_name: validPayload.full_name,
        p_phone: validPayload.phone,
        p_bvn: validPayload.bvn,
        p_bank_code: validPayload.bank_code,
        p_account_number: validPayload.account_number,
        p_account_name: validPayload.account_name,
      },
    ],
  ]);
});

test("approval requires an uploaded document before atomic provisioning", async () => {
  const calls = [];
  const db = {
    from(table) {
      calls.push(["from", table]);
      return this;
    },
    select(columns) {
      calls.push(["select", columns]);
      return this;
    },
    eq(column, value) {
      calls.push(["eq", column, value]);
      return this;
    },
    async maybeSingle() {
      calls.push(["maybeSingle"]);
      return {
        data: {
          nin_document_url: "private/document",
          proof_of_address_url: null,
          selfie_url: null,
        },
        error: null,
      };
    },
    async rpc(name, args) {
      calls.push([name, args]);
      return {
        data: {
          id: "kyc-id",
          status: name.includes("approve") ? "approved" : "rejected",
        },
        error: null,
      };
    },
  };

  const verifyDocuments = async () => ({
    success: true,
    data: { nin: "signed-nin", proofOfAddress: null, selfie: null },
  });
  assert.equal(
    (await approveKyc(db, "kyc-id", verifyDocuments)).data.status,
    "approved",
  );
  assert.equal(
    (await rejectKyc(db, "kyc-id", "Document is unreadable")).data.status,
    "rejected",
  );
  assert.deepEqual(calls, [
    ["approve_runner_kyc_atomic", { p_kyc_id: "kyc-id" }],
    [
      "reject_runner_kyc_atomic",
      { p_kyc_id: "kyc-id", p_reason: "Document is unreadable" },
    ],
  ]);
});

test("approval fails closed when no KYC document is attached", async () => {
  const calls = [];
  const db = {
    from() {
      return this;
    },
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return {
        data: {
          nin_document_url: null,
          proof_of_address_url: "  ",
          selfie_url: null,
        },
        error: null,
      };
    },
    async rpc() {
      calls.push("rpc");
      return { data: { status: "approved" }, error: null };
    },
  };

  await assert.rejects(
    () =>
      approveKyc(db, "kyc-id", async () => ({
        success: false,
        data: { nin: null, proofOfAddress: null, selfie: null },
      })),
    (error) => {
      assert.equal(error.status, 409);
      assert.match(error.message, /At least one supporting document/);
      return true;
    },
  );
  assert.deepEqual(calls, []);
});

test("approval fails closed when KYC document lookup is unavailable", async () => {
  const calls = [];
  const db = {
    from() {
      return this;
    },
    select() {
      return this;
    },
    eq() {
      return this;
    },
    async maybeSingle() {
      return { data: null, error: { message: "catalog unavailable" } };
    },
    async rpc() {
      calls.push("rpc");
      return { data: { status: "approved" }, error: null };
    },
  };

  await assert.rejects(
    () =>
      approveKyc(db, "kyc-id", async () => {
        throw new Error("KYC application not found");
      }),
    /Unable to verify supporting documents before approval/,
  );
  assert.deepEqual(calls, []);
});

test("rejected applications remain blocked from resubmission", async () => {
  const db = {
    async rpc(name) {
      assert.equal(name, "submit_runner_kyc_atomic");
      return {
        data: null,
        error: {
          code: "P0001",
          message:
            "Rejected KYC applications require support review. Supplied NIN 12345678901",
        },
      };
    },
  };

  const result = await submitKyc(db, "applicant-id", validPayload);
  assert.deepEqual(result, {
    success: false,
    message: "Rejected applications require ERS Support review.",
  });
  assert.doesNotMatch(result.message, /applicant-id|12345678901/);
});

test("approval RPC failure is surfaced without separate profile or runner writes", async () => {
  const calls = [];
  const db = {
    from(table) {
      calls.push(["from", table]);
      return this;
    },
    select(columns) {
      calls.push(["select", columns]);
      return this;
    },
    eq(column, value) {
      calls.push(["eq", column, value]);
      return this;
    },
    async maybeSingle() {
      calls.push(["maybeSingle"]);
      return {
        data: { nin_document_url: "private/document" },
        error: null,
      };
    },
    async rpc(name, args) {
      calls.push([name, args]);
      return { data: null, error: { message: "transaction failed" } };
    },
  };

  await assert.rejects(
    () =>
      approveKyc(db, "kyc-id", async () => ({
        success: true,
        data: { nin: "signed-nin", proofOfAddress: null, selfie: null },
      })),
    /transaction failed/,
  );
  assert.deepEqual(calls, [
    ["approve_runner_kyc_atomic", { p_kyc_id: "kyc-id" }],
  ]);
});

test("admin authorization denies customers and allows admins", () => {
  const middleware = authorizeAdmin();
  const response = {
    statusCode: 200,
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

  middleware({ user: { role: "client" } }, response, () => {
    nextCalled = true;
  });
  assert.equal(response.statusCode, 403);
  assert.equal(nextCalled, false);

  middleware({ user: { role: "admin" } }, response, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
});

test("migration provisions privileges only in the transactional admin RPC", async () => {
  const migration = await readFile(
    new URL(
      "../../../supabase/migrations/20261129123700_secure_runner_kyc_provisioning.sql",
      import.meta.url,
    ),
    "utf8",
  );
  const approval = migration.match(
    /create or replace function public\.approve_runner_kyc_atomic[\s\S]*?\n\$\$;/i,
  )?.[0];
  const submission = migration.match(
    /create or replace function public\.submit_runner_kyc_atomic[\s\S]*?\n\$\$;/i,
  )?.[0];

  assert.ok(approval);
  assert.ok(submission);
  assert.match(migration, /'client'\s*\)\s*on conflict/i);
  assert.doesNotMatch(migration, /raw_user_meta_data\s*->>\s*'role'/i);
  assert.match(migration, /and role = 'client'/i);
  assert.match(
    migration,
    /revoke all on table public\.profiles from public, anon, authenticated/i,
  );
  assert.match(
    migration,
    /revoke all on table public\.kyc_profiles from public, anon, authenticated/i,
  );
  assert.match(submission, /for update/i);
  assert.match(submission, /insert into public\.kyc_profiles/i);
  assert.doesNotMatch(submission, /update public\.(profiles|users|runners)/i);
  assert.match(
    migration,
    /grant execute on function public\.submit_runner_kyc_atomic\(uuid, text, text, text, text, text, text\) to service_role/i,
  );
  assert.match(approval, /for update/i);
  assert.match(approval, /insert into public\.users/i);
  assert.match(approval, /insert into public\.runners/i);
  assert.match(approval, /is_available\)\s*values[\s\S]*?false/i);
  assert.match(
    approval,
    /update public\.profiles[\s\S]*?role = 'runner'[\s\S]*?verified = true/i,
  );
  assert.match(
    approval,
    /update public\.kyc_profiles[\s\S]*?status = 'approved'/i,
  );
  assert.match(
    migration,
    /grant execute on function public\.approve_runner_kyc_atomic\(uuid\) to service_role/i,
  );
  assert.match(
    migration,
    /grant execute on function public\.reject_runner_kyc_atomic\(uuid, text\) to service_role/i,
  );
  assert.match(migration, /^\s*begin;/i);
  assert.match(migration, /commit;\s*$/i);
});

test("admin KYC routes retain authentication, role, and AAL2 middleware order", async () => {
  const source = await readFile(
    new URL("../routes/adminKyc.js", import.meta.url),
    "utf8",
  );
  const protectedHandlerCount = source.match(
    /authenticate,\s*authorizeAdmin\(\),\s*requireAdminAal2\(\),\s*async \(req, res\) => \{/g,
  )?.length;
  assert.equal(protectedHandlerCount, 4);
  for (const route of [
    'router.get(\n  "/",',
    'router.get(\n  "/:id/documents",',
    'router.post(\n  "/:id/approve",',
    'router.post(\n  "/:id/reject",',
  ]) {
    assert.ok(source.includes(route), `Expected admin KYC route ${route}`);
  }
});

test("customer and runner KYC upload routes remain outside admin MFA enforcement", async () => {
  const source = await readFile(
    new URL("../routes/storage.js", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /"\/upload",\s*authenticateMiddleware,\s*authorizeMiddleware\("client", "runner"\)/,
  );
  assert.doesNotMatch(source, /requireAdminAal2/);
});
