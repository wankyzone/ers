import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import { authorize } from "../modules/protect/authorize.js";
import { resolveAccountCapabilities } from "../modules/protect/accountCapabilities.js";
import { getRunnerApplicationStatus } from "../services/runnerApplicationStatus.js";

function authorizationResult(role, user) {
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

  authorize(role)( { user }, response, () => {
    nextCalled = true;
  });

  return { response, nextCalled };
}

test("customer role is retained while runner capability requires verified provisioning", () => {
  const customer = { id: "customer-1", role: "client", verified: false };
  const legacyRunner = { id: "legacy-runner", role: "runner", verified: true };

  assert.deepEqual(resolveAccountCapabilities(customer, null), {
    customer: true,
    runner: false,
  });
  assert.deepEqual(
    resolveAccountCapabilities({ ...customer, verified: true }, null),
    { customer: true, runner: false }
  );
  assert.deepEqual(
    resolveAccountCapabilities(
      legacyRunner,
      { id: "legacy-runner" },
      { status: "approved" }
    ),
    { customer: true, runner: true }
  );
  assert.deepEqual(
    resolveAccountCapabilities(
      legacyRunner,
      { id: "legacy-runner" },
      { status: "pending" }
    ),
    { customer: true, runner: false }
  );
  assert.deepEqual(
    resolveAccountCapabilities(
      { ...customer, verified: true },
      { id: "another-user" },
      { status: "approved" }
    ),
    { customer: true, runner: false }
  );
});

test("runner capability fails closed for missing, inconsistent, unverified, pending, or rejected records", () => {
  const verifiedProfile = {
    id: "runner-1",
    role: "client",
    verified: true,
  };
  const validRunner = { id: "runner-1" };

  for (const [profile, runnerRecord, kycRecord] of [
    [null, validRunner, { status: "approved" }],
    [{ ...verifiedProfile, role: "admin" }, validRunner, { status: "approved" }],
    [{ ...verifiedProfile, verified: false }, validRunner, { status: "approved" }],
    [verifiedProfile, null, { status: "approved" }],
    [verifiedProfile, { id: "another-user" }, { status: "approved" }],
    [verifiedProfile, validRunner, null],
    [verifiedProfile, validRunner, { status: "pending" }],
    [verifiedProfile, validRunner, { status: "rejected" }],
  ]) {
    const capabilities = resolveAccountCapabilities(
      profile,
      runnerRecord,
      kycRecord,
    );
    assert.equal(capabilities.runner, false);
  }

  assert.deepEqual(
    resolveAccountCapabilities(verifiedProfile, validRunner, {
      status: "approved",
    }),
    { customer: true, runner: true },
  );
});

test("customer authorization remains available to approved runners, runner authorization fails closed", () => {
  const pending = { id: "pending", role: "client", capabilities: { customer: true, runner: false } };
  const rejected = { id: "rejected", role: "client", capabilities: { customer: true, runner: false } };
  const approved = { id: "approved", role: "client", capabilities: { customer: true, runner: true } };

  assert.equal(authorizationResult("client", pending).nextCalled, true);
  assert.equal(authorizationResult("client", rejected).nextCalled, true);
  assert.equal(authorizationResult("client", approved).nextCalled, true);

  assert.equal(authorizationResult("runner", pending).response.statusCode, 403);
  assert.equal(authorizationResult("runner", rejected).response.statusCode, 403);
  assert.equal(authorizationResult("runner", approved).nextCalled, true);

  assert.equal(
    authorizationResult("runner", { id: "spoofed", role: "runner" }).response.statusCode,
    403
  );
});

test("runner application status queries only the authenticated user's record and omits KYC secrets", async () => {
  const calls = [];
  const record = {
    status: "rejected",
    rejection_reason: "Document unreadable",
    rejected_at: "2026-04-02T10:00:00Z",
    bvn: "secret-bvn",
    account_number: "secret-account",
    nin_document_url: "private-document-url",
  };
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
    order(column, options) {
      calls.push(["order", column, options]);
      return this;
    },
    limit(count) {
      calls.push(["limit", count]);
      return this;
    },
    async maybeSingle() {
      return { data: record, error: null };
    },
  };

  const status = await getRunnerApplicationStatus(db, "verified-user-id", {
    customer: true,
    runner: false,
  });

  assert.deepEqual(status, {
    status: "rejected",
    rejection_reason: "Document unreadable",
    rejected_at: "2026-04-02T10:00:00Z",
    capabilities: { customer: true, runner: false },
  });
  assert.deepEqual(calls, [
    ["from", "kyc_profiles"],
    ["select", "status, rejection_reason, rejected_at, nin_document_url, proof_of_address_url, selfie_url"],
    ["eq", "user_id", "verified-user-id"],
    ["order", "created_at", { ascending: false }],
    ["limit", 1],
  ]);
  assert.equal("bvn" in status, false);
  assert.equal("account_number" in status, false);
  assert.equal("nin_document_url" in status, false);
});

test("pending application exposes only a document-presence indicator", async () => {
  for (const [record, expected] of [
    [{
      status: "pending",
      nin_document_url: null,
      proof_of_address_url: " ",
      selfie_url: null,
    }, false],
    [{
      status: "pending",
      nin_document_url: "authenticated-user/private/nin.jpg",
      proof_of_address_url: null,
      selfie_url: null,
    }, true],
  ]) {
    const db = {
      from() { return this; },
      select(columns) {
        assert.match(columns, /nin_document_url/);
        assert.doesNotMatch(columns, /account_number|bvn/);
        return this;
      },
      eq(column, userId) {
        assert.equal(column, "user_id");
        assert.equal(userId, "applicant-id");
        return this;
      },
      order() { return this; },
      limit() { return this; },
      async maybeSingle() { return { data: record, error: null }; },
    };

    const status = await getRunnerApplicationStatus(db, "applicant-id", {
      customer: true,
      runner: false,
    });

    assert.equal(status.status, "pending");
    assert.equal(status.has_documents, expected);
    assert.equal("nin_document_url" in status, false);
    assert.equal("proof_of_address_url" in status, false);
    assert.equal("bvn" in status, false);
  }
});

test("missing runner application is reported without exposing another user's data", async () => {
  const db = {
    from() { return this; },
    select() { return this; },
    eq(_column, userId) {
      assert.equal(userId, "session-user");
      return this;
    },
    order() { return this; },
    limit() { return this; },
    async maybeSingle() { return { data: null, error: null }; },
  };

  assert.deepEqual(
    await getRunnerApplicationStatus(db, "session-user", {
      customer: true,
      runner: false,
    }),
    { status: "not_applied", capabilities: { customer: true, runner: false } }
  );
});

test("application status route uses authenticated identity and protects the runner view", async () => {
  const kycSource = await readFile(
    new URL("../routes/kyc.js", import.meta.url),
    "utf8"
  );
  const statusRoute = kycSource.match(
    /router\.get\(\s*"\/status"[\s\S]*?\n\);/
  )?.[0];
  assert.ok(statusRoute);
  assert.match(statusRoute, /authenticate/);
  assert.match(statusRoute, /authorize\("client", "runner"\)/);
  assert.match(statusRoute, /req\.user\.id/);
  assert.doesNotMatch(statusRoute, /req\.(?:body|params|query)\.user_?id|x-user-id/i);

  const errandsSource = await readFile(
    new URL("../routes/errands.js", import.meta.url),
    "utf8"
  );
  assert.match(errandsSource, /req\.query\.view \?\? 'customer'/);
  assert.match(errandsSource, /req\.user\.capabilities\?\.customer !== true/);
  assert.match(errandsSource, /req\.user\.capabilities\?\.runner !== true/);
});

test("additive migration retains customer role and replaces acceptance in place", async () => {
  const migration = await readFile(
    new URL(
      "../../../supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql",
      import.meta.url
    ),
    "utf8"
  );
  const approval = migration.match(
    /create or replace function public\.approve_runner_kyc_atomic[\s\S]*?\n\$\$;/i
  )?.[0];
  const acceptance = migration.match(
    /create or replace function public\.accept_errand_atomic[\s\S]*?\n\$\$;/i
  )?.[0];

  assert.ok(approval);
  assert.ok(acceptance);
  assert.match(approval, /insert into public\.runners[\s\S]*?is_available\)\s*values[\s\S]*?false/i);
  assert.match(approval, /update public\.profiles[\s\S]*?verified = true/i);
  assert.doesNotMatch(approval, /set role\s*=\s*'runner'/i);
  assert.match(approval, /update public\.kyc_profiles[\s\S]*?status = 'approved'/i);
  assert.match(acceptance, /role not in \('client', 'runner'\)/i);
  assert.match(acceptance, /from public\.kyc_profiles k[\s\S]*?k\.status = 'approved'/i);
  assert.match(acceptance, /for update/i);
  assert.match(acceptance, /already has an active errand/i);
  assert.match(migration, /grant execute on function public\.accept_errand_atomic\(uuid, uuid\)\s+to service_role/i);
  assert.match(migration, /drop policy if exists "Open errands visibility"/i);
  assert.match(migration, /drop policy if exists read_available_errands/i);
  assert.match(migration, /drop policy if exists "Clients can insert errands"/i);
  assert.doesNotMatch(migration, /create policy errands_update_customer_or_approved_runner/i);
  assert.match(migration, /p\.verified is true/i);
  assert.match(migration, /join public\.kyc_profiles k on k\.user_id = p\.id/i);
  assert.match(migration, /grant execute on function public\.current_user_has_approved_runner_capability\(\) to authenticated/i);
  assert.match(migration, /^\s*begin;/i);
  assert.match(migration, /commit;\s*$/i);
});
