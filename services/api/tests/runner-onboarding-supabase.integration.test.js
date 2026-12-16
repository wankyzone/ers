import test, { after } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const execFileAsync = promisify(execFile);
const DB_URL =
  process.env.ERS_TEST_DATABASE_URL ??
  "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const LOCAL_DB_CONTAINER = "supabase_db_ers";
let useContainerPsql = false;

async function psql(sql) {
  const command = useContainerPsql
    ? execFileAsync(
        "docker",
        [
          "exec",
          LOCAL_DB_CONTAINER,
          "psql",
          "-U",
          "postgres",
          "-d",
          "postgres",
          "--no-psqlrc",
          "--tuples-only",
          "--no-align",
          "-c",
          sql,
        ],
        { maxBuffer: 10 * 1024 * 1024 }
      )
    : execFileAsync(
        "psql",
        [DB_URL, "--no-psqlrc", "--tuples-only", "--no-align", "-c", sql],
        { maxBuffer: 10 * 1024 * 1024 }
      );
  const { stdout } = await command;
  return stdout.trim();
}

async function psqlExpectFailure(sql) {
  try {
    if (useContainerPsql) {
      await execFileAsync(
        "docker",
        [
          "exec",
          LOCAL_DB_CONTAINER,
          "psql",
          "-U",
          "postgres",
          "-d",
          "postgres",
          "--no-psqlrc",
          "--tuples-only",
          "--no-align",
          "-c",
          sql,
        ],
        { maxBuffer: 10 * 1024 * 1024 }
      );
    } else {
      await execFileAsync(
        "psql",
        [DB_URL, "--no-psqlrc", "--tuples-only", "--no-align", "-c", sql],
        { maxBuffer: 10 * 1024 * 1024 }
      );
    }
    assert.fail("Expected PostgreSQL command to fail");
  } catch (error) {
    return `${error.stderr ?? ""}${error.stdout ?? ""}`.trim();
  }
}

let infrastructureAvailable = false;
let storageClient;
let createdStorageBucket = false;
let reviewDocumentPath;

test("supabase onboarding database suite preflight", async (t) => {
  const databaseHost = new URL(DB_URL).hostname;
  if (!["127.0.0.1", "localhost", "::1"].includes(databaseHost)) {
    t.skip(`BLOCKED: refusing database writes to non-local host ${databaseHost}.`);
    return;
  }

  try {
    await execFileAsync(
      "docker",
      [
        "exec",
        LOCAL_DB_CONTAINER,
        "psql",
        "-U",
        "postgres",
        "-d",
        "postgres",
        "--no-psqlrc",
        "--tuples-only",
        "--no-align",
        "-c",
        "select 1;",
      ],
      { maxBuffer: 1024 * 1024 }
    );
    useContainerPsql = true;
  } catch (error) {
    const message = error.stderr ?? error.message ?? "";
    t.skip(`BLOCKED: disposable local Supabase/PostgreSQL is unavailable. ${message}`);
    return;
  }

  const required = await psql(`
    select count(*)::text
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in (
        'submit_runner_kyc_atomic',
        'approve_runner_kyc_atomic',
        'reject_runner_kyc_atomic',
        'accept_errand_atomic',
        'current_user_has_approved_runner_capability'
      );
  `);
  if (required !== "5") {
    t.skip(
      `BLOCKED: migrations 3 and 4 together are not available; found ${required}/5 required RPCs/functions.`
    );
    return;
  }

  const appliedMigrations = await psql(`
    select count(*)::text
    from supabase_migrations.schema_migrations
    where version in ('20261129123700', '20261129130000');
  `);
  if (appliedMigrations !== "2") {
    t.skip(
      `BLOCKED: both migration 3 and migration 4 must be applied; found ${appliedMigrations}/2.`
    );
    return;
  }

  infrastructureAvailable = true;
});

test("migration 3 alone is not the final acceptable database state", async (t) => {
  if (!infrastructureAvailable) {
    t.skip("BLOCKED: disposable database unavailable");
    return;
  }

  const migration4 = await readFile(
    new URL(
      "../../../supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql",
      import.meta.url
    ),
    "utf8"
  );
  assert.match(migration4, /approved_runner_capability/i);
  assert.match(migration4, /p\.role in \('client', 'runner'\)/i);
});

test("private KYC document review returns a signed URL, not a storage path", async (t) => {
  if (!infrastructureAvailable) {
    t.skip("BLOCKED: disposable database unavailable");
    return;
  }

  const { stdout } = await execFileAsync(
    "pnpm",
    ["exec", "supabase", "status", "--output", "env"],
    { maxBuffer: 1024 * 1024 }
  );
  const environment = Object.fromEntries(
    stdout.split(/\r?\n/).flatMap((line) => {
      const match = line.match(/^([A-Z_]+)="?(.*?)"?$/);
      return match ? [[match[1], match[2]]] : [];
    })
  );
  assert.equal(new URL(environment.API_URL).hostname, "127.0.0.1");

  storageClient = createClient(environment.API_URL, environment.SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  process.env.SUPABASE_URL = environment.API_URL;
  process.env.SUPABASE_SERVICE_ROLE_KEY = environment.SERVICE_ROLE_KEY;

  const bucketResult = await storageClient.storage.getBucket("runner-verification");
  if (bucketResult.error) {
    const created = await storageClient.storage.createBucket("runner-verification", {
      public: false,
    });
    assert.ifError(created.error);
    createdStorageBucket = true;
  } else {
    assert.equal(bucketResult.data.public, false, "KYC documents bucket must be private");
  }

  const applicantId = "00000000-0000-0000-0000-000000001611";
  const reviewApplicantId = "00000000-0000-0000-0000-000000001613";
  await psql(`
    insert into auth.users (
      id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
    ) values (
      '${reviewApplicantId}', 'authenticated', 'authenticated',
      'onboarding-document-review@example.test', now(), now(), '{}', '{}'
    );
    insert into public.users (id, email, full_name, role, kyc_verified)
    values (
      '${reviewApplicantId}', 'onboarding-document-review@example.test',
      'Document Review Applicant', 'client', false
    ) on conflict (id) do update
      set email = excluded.email, role = 'client', kyc_verified = false;
    insert into public.profiles (id, email, role, verified, full_name)
    values (
      '${reviewApplicantId}', 'onboarding-document-review@example.test',
      'client', false, 'Document Review Applicant'
    ) on conflict (id) do update
      set role = 'client', verified = false, full_name = 'Document Review Applicant';
    select public.submit_runner_kyc_atomic(
      '${reviewApplicantId}'::uuid,
      'Document Review Applicant'::text,
      '+234 801 234 5678'::text,
      '12345678901'::text,
      '12345678901'::text,
      '0123456789'::text,
      'Document Review Applicant'::text
    );
  `);
  const kycId = await psql(`
    select id::text from public.kyc_profiles where user_id = '${reviewApplicantId}';
  `);
  reviewDocumentPath = `${reviewApplicantId}/nin/review-test.jpg`;
  const upload = await storageClient.storage
    .from("runner-verification")
    .upload(reviewDocumentPath, Buffer.from([0xff, 0xd8, 0xff, 0x00]), {
      contentType: "image/jpeg",
      upsert: true,
    });
  assert.ifError(upload.error);

  const update = await storageClient
    .from("kyc_profiles")
    .update({ nin_document_url: reviewDocumentPath })
    .eq("id", kycId);
  assert.ifError(update.error);

  const { getRunnerDocuments } = await import("../services/storageService.js");
  const documents = await getRunnerDocuments(kycId);
  const signedUrl = documents.data.nin;
  assert.equal(typeof signedUrl, "string");
  assert.match(signedUrl, /\/storage\/v1\/object\/sign\/runner-verification\//);
  assert.notEqual(signedUrl, reviewDocumentPath);
  assert.ok(new URL(signedUrl).searchParams.has("token"));
});

test("approval final state is atomic and preserves the customer record", async (t) => {
  if (!infrastructureAvailable) {
    t.skip("BLOCKED: disposable database unavailable");
    return;
  }

  const id = "00000000-0000-0000-0000-000000001611";
  await psql(`
    insert into auth.users (
      id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
    ) values (
      '${id}', 'authenticated', 'authenticated', 'onboarding-approval@example.test',
      now(), now(), '{}', '{}'
    ) on conflict (id) do update set email = excluded.email;

    insert into public.users (id, email, full_name, role, kyc_verified)
    values ('${id}', 'onboarding-approval@example.test', 'Onboarding Applicant', 'client', false)
    on conflict (id) do update set role = 'client', kyc_verified = false;

    insert into public.profiles (id, email, role, verified, full_name)
    values ('${id}', 'onboarding-approval@example.test', 'client', false, 'Onboarding Applicant')
    on conflict (id) do update set role = 'client', verified = false, full_name = 'Onboarding Applicant';

    insert into public.wallets (user_id, balance, available_balance, escrow_balance, pending_balance)
    values ('${id}', 25000, 25000, 0, 0)
    on conflict (user_id) do update set balance = 25000, available_balance = 25000;

    select public.submit_runner_kyc_atomic(
      '${id}'::uuid,
      'Onboarding Applicant'::text,
      '+234 801 234 5678'::text,
      '12345678901'::text,
      '12345678901'::text,
      '0123456789'::text,
      'Onboarding Applicant'::text
    );

    update public.kyc_profiles
       set nin_document_url = 'private/onboarding/nin.jpg'
     where user_id = '${id}';

    insert into public.errands (
      id, client_id, title, description, pickup_location, delivery_location, price,
      payout_amount, status, escrow_status
    ) values (
      '00000000-0000-0000-0000-000000001621',
      '${id}', 'Historical Errand', 'Pre-approval confirmed errand',
      'Pickup', 'Delivery', 5000, 4500, 'confirmed', 'released'
    ) on conflict (id) do update
      set client_id = excluded.client_id, status = 'confirmed';
  `);

  const before = await psql(`
    select p.role || '|' || p.verified || '|' || w.available_balance || '|' || k.status
    from public.profiles p
    join public.wallets w on w.user_id = p.id
    join public.kyc_profiles k on k.user_id = p.id
    where p.id = '${id}';
  `);
  assert.equal(before, "client|false|25000|pending");

  await psql(`
    select public.approve_runner_kyc_atomic(
      (select id from public.kyc_profiles where user_id = '${id}')
    );
  `);

  const after = await psql(`
    select p.role || '|' || p.verified || '|' || w.available_balance || '|' || k.status
    || '|' || coalesce(r.is_available::text, 'missing')
    from public.profiles p
    join public.wallets w on w.user_id = p.id
    join public.kyc_profiles k on k.user_id = p.id
    left join public.runners r on r.id = p.id
    where p.id = '${id}';
  `);
  assert.equal(after, "client|true|25000|approved|false");

  await psql(`
    select public.create_errand_atomic(
      '${id}'::uuid,
      'Post-approval Errand'::text,
      'Customer capability remains active'::text,
      'New Pickup'::text,
      'New Delivery'::text,
      'Post-approval customer errand'::text,
      1000::numeric,
      'onboarding-post-approval-key'::text
    );
  `);

  const customerState = await psql(`
    select
      p.id || '|' || p.role || '|' || p.email || '|' || p.full_name,
      w.balance || '|' || w.available_balance,
      count(e.id)::text
    from public.profiles p
    join public.wallets w on w.user_id = p.id
    join public.errands e on e.client_id = p.id
    where p.id = '${id}'
    group by p.id, p.role, p.email, p.full_name, w.balance, w.available_balance;
  `);
  assert.match(customerState, new RegExp(`^${id}\\|client\\|onboarding-approval@example\\.test\\|Onboarding Applicant`));
  assert.match(customerState, /\|24000\|24000\|2$/);

  const errandHistory = await psql(`
    select count(*)::text
    from public.errands
    where client_id = '${id}'
      and status = 'confirmed';
  `);
  assert.equal(errandHistory, "1");

  const authenticatedAccess = await psql(`
    begin;
    set local role authenticated;
    set local request.jwt.claim.sub = '${id}';
    select
      public.current_user_has_approved_runner_capability()::text
      || '|' || (select count(*)::text from public.errands where client_id = '${id}')
      || '|' || (select count(*)::text from public.wallets where user_id = '${id}');
    rollback;
  `);
  assert.equal(authenticatedAccess.split("\n").at(-2), "true|2|0");
});

test("approval transaction failure leaves no partial final state", async (t) => {
  if (!infrastructureAvailable) {
    t.skip("BLOCKED: disposable database unavailable");
    return;
  }

  const id = "00000000-0000-0000-0000-000000001612";
  await psql(`
    insert into auth.users (
      id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
    ) values (
      '${id}', 'authenticated', 'authenticated',
      'onboarding-atomicity@example.test', now(), now(), '{}', '{}'
    ) on conflict (id) do update set email = excluded.email;

    insert into public.users (id, email, full_name, role, kyc_verified)
    values ('${id}', 'onboarding-atomicity@example.test', 'Atomicity Applicant', 'client', false)
    on conflict (id) do update set role = 'client', kyc_verified = false;

    insert into public.profiles (id, email, role, verified, full_name)
    values ('${id}', 'onboarding-atomicity@example.test', 'client', false, 'Atomicity Applicant')
    on conflict (id) do update set role = 'client', verified = false;

    insert into public.kyc_profiles (
      id, user_id, full_name, phone, bvn, bank_code, account_number, account_name,
      nin_document_url, status
    ) values (
      '${id}', '${id}', 'Atomicity Applicant', '+234 801 234 5678',
      '12345678901',       '12345678901', '0123456789', 'Atomicity Applicant',
      'private/atomicity/nin.jpg', 'pending'
    ) on conflict (id) do update set status = 'pending';

    create or replace function public.test_fail_runner_kyc_approval()
    returns trigger
    language plpgsql
    as $$
    begin
      if new.status = 'approved' then
        raise exception 'test failure after runner provisioning writes';
      end if;
      return new;
    end;
    $$;
    drop trigger if exists test_fail_runner_kyc_approval on public.kyc_profiles;
    create trigger test_fail_runner_kyc_approval
      before update on public.kyc_profiles
      for each row execute function public.test_fail_runner_kyc_approval();
  `);

  const error = await psqlExpectFailure(`
    select public.approve_runner_kyc_atomic('${id}');
  `);
  assert.match(error, /test failure after runner provisioning writes/i);

  const state = await psql(`
    select p.role || '|' || p.verified || '|' || u.role || '|'
      || u.kyc_verified || '|' || k.status || '|'
      || coalesce(r.id::text, 'none')
    from public.profiles p
    join public.users u on u.id = p.id
    join public.kyc_profiles k on k.user_id = p.id
    left join public.runners r on r.id = p.id
    where p.id = '${id}';
  `);
  assert.equal(state, "client|false|client|false|pending|none");
});

test("rejection RPC keeps the applicant a customer and denies runner capability", async (t) => {
  if (!infrastructureAvailable) {
    t.skip("BLOCKED: disposable database unavailable");
    return;
  }

  const id = "00000000-0000-0000-0000-000000001614";
  await psql(`
    insert into auth.users (
      id, aud, role, email, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
    ) values (
      '${id}', 'authenticated', 'authenticated',
      'onboarding-rejection@example.test', now(), now(), '{}', '{}'
    ) on conflict (id) do update set email = excluded.email;

    insert into public.users (id, email, full_name, role, kyc_verified)
    values ('${id}', 'onboarding-rejection@example.test', 'Rejected Applicant', 'client', false)
    on conflict (id) do update set role = 'client', kyc_verified = false;

    insert into public.profiles (id, email, role, verified, full_name)
    values ('${id}', 'onboarding-rejection@example.test', 'client', false, 'Rejected Applicant')
    on conflict (id) do update set role = 'client', verified = false;

    select public.submit_runner_kyc_atomic(
      '${id}'::uuid,
      'Rejected Applicant'::text,
      '+234 801 234 5678'::text,
      '12345678901'::text,
      '12345678901'::text,
      '0123456789'::text,
      'Rejected Applicant'::text
    );
    select public.reject_runner_kyc_atomic(
      (select id from public.kyc_profiles where user_id = '${id}'),
      'Document is unreadable'
    );
  `);

  const state = await psql(`
    select p.role || '|' || p.verified || '|' || k.status || '|'
      || coalesce(u.kyc_verified::text, 'missing')
    from public.profiles p
    join public.kyc_profiles k on k.user_id = p.id
    join public.users u on u.id = p.id
    where p.id = '${id}';
  `);
  assert.equal(state, "client|false|rejected|false");

  const runnerCapability = await psql(`
    begin;
    set local role authenticated;
    set local request.jwt.claim.sub = '${id}';
    select public.current_user_has_approved_runner_capability()::text;
    rollback;
  `);
  assert.equal(runnerCapability.split("\n").at(-2), "false");
});

after(async () => {
  if (!infrastructureAvailable) return;
  await psql(`
    drop trigger if exists test_fail_runner_kyc_approval on public.kyc_profiles;
    drop function if exists public.test_fail_runner_kyc_approval();
  `);
  if (storageClient && reviewDocumentPath) {
    await storageClient.storage
      .from("runner-verification")
      .remove([reviewDocumentPath]);
  }
  if (storageClient && createdStorageBucket) {
    await storageClient.storage.deleteBucket("runner-verification");
  }
  await psql(`
    delete from public.transactions
    where user_id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
    delete from public.errands
    where id = '00000000-0000-0000-0000-000000001621'
       or (client_id = '00000000-0000-0000-0000-000000001611'
           and title = 'Post-approval Errand');
    delete from public.kyc_profiles
    where user_id = '00000000-0000-0000-0000-000000001613';
    delete from public.profiles
    where id = '00000000-0000-0000-0000-000000001613';
    delete from public.users
    where id = '00000000-0000-0000-0000-000000001613';
    delete from auth.users
    where id = '00000000-0000-0000-0000-000000001613';
    delete from public.kyc_profiles
    where user_id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
    delete from public.wallets
    where user_id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
    delete from public.runners
    where id = '00000000-0000-0000-0000-000000001611';
    delete from public.profiles
    where id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
    delete from public.users
    where id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
    delete from auth.users
    where id in (
      '00000000-0000-0000-0000-000000001611',
      '00000000-0000-0000-0000-000000001612',
      '00000000-0000-0000-0000-000000001614'
    );
  `);
});
