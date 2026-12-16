import assert from "node:assert/strict";
import test from "node:test";
import { forwardRunnerApplicationRequest } from "../lib/runner-application-api.ts";

function createSupabase({
  user = { id: "customer-1", email_confirmed_at: "2026-01-01T00:00:00Z" },
  profile = { id: "customer-1", role: "client" },
  session = {
    user: { id: "customer-1" },
    access_token: "customer-access-token",
  },
  runnerCapability = false,
  capabilityError = null,
} = {}) {
  return {
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({ data: { session }, error: null }),
    },
    rpc: async (name) => {
      assert.equal(name, "current_user_has_approved_runner_capability");
      return { data: runnerCapability, error: capabilityError };
    },
    from(table) {
      assert.equal(table, "profiles");
      return {
        select() { return this; },
        eq(column, value) {
          assert.equal(column, "id");
          assert.equal(value, user?.id);
          return this;
        },
        maybeSingle: async () => ({ data: profile, error: null }),
      };
    },
  };
}

function createRequest(method, body) {
  return new Request(`https://ers.example/api/runner-application/${method}`, {
    method: method === "status" ? "GET" : "POST",
    headers:
      method === "status"
        ? {}
        : {
            origin: "https://ers.example",
            host: "ers.example",
            "content-type": "application/json",
          },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

test("customer status proxy forwards the session token server-side only", async () => {
  let upstream;
  const response = await forwardRunnerApplicationRequest(
    createRequest("status"),
    "status",
    {
      supabase: createSupabase(),
      apiBaseUrl: "https://api.ers.example",
      isTrustedOrigin: () => true,
      fetcher: async (url, init) => {
        upstream = { url: String(url), init };
        return Response.json({
          status: "not_applied",
          capabilities: { customer: true, runner: false },
        });
      },
    },
  );

  assert.equal(response.status, 200);
  assert.equal(upstream.url, "https://api.ers.example/api/kyc/status");
  assert.equal(upstream.init.headers.get("authorization"), "Bearer customer-access-token");
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.doesNotMatch(await response.text(), /customer-access-token/);
});

test("customer application remains available when Runner capability RPC is unavailable", async () => {
  let called = false;
  const response = await forwardRunnerApplicationRequest(
    createRequest("status"),
    "status",
    {
      supabase: createSupabase({
        capabilityError: { message: "RPC unavailable" },
      }),
      apiBaseUrl: "https://api.ers.example",
      isTrustedOrigin: () => true,
      fetcher: async () => {
        called = true;
        return Response.json({
          status: "pending",
          has_documents: false,
          capabilities: { customer: true, runner: false },
        });
      },
    },
  );

  assert.equal(called, true);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).status, "pending");
});

test("submission requires verified Customer access and a trusted same-origin request", async () => {
  const body = {
    full_name: "Alex Runner",
    phone: "+234 801 234 5678",
    bvn: "12345678901",
    bank_code: "10987654321",
    account_number: "0123456789",
    account_name: "Alex Runner",
  };
  let called = false;
  const deps = {
    supabase: createSupabase(),
    apiBaseUrl: "https://api.ers.example",
    isTrustedOrigin: () => false,
    fetcher: async () => {
      called = true;
      return Response.json({ success: true });
    },
  };
  const untrusted = await forwardRunnerApplicationRequest(
    createRequest("submit", body),
    "submit",
    deps,
  );
  assert.equal(untrusted.status, 403);
  assert.equal(called, false);

  const unverified = await forwardRunnerApplicationRequest(
    createRequest("submit", body),
    "submit",
    {
      ...deps,
      isTrustedOrigin: () => true,
      supabase: createSupabase({
        user: { id: "customer-1", email_confirmed_at: null },
      }),
    },
  );
  assert.equal(unverified.status, 403);
  assert.equal(called, false);

  const nonCustomer = await forwardRunnerApplicationRequest(
    createRequest("submit", body),
    "submit",
    {
      ...deps,
      isTrustedOrigin: () => true,
      supabase: createSupabase({
        profile: { id: "customer-1", role: "admin" },
      }),
    },
  );
  assert.equal(nonCustomer.status, 403);
  assert.equal(called, false);
});

test("submission forwards the unchanged API contract without logging identity data", async () => {
  const payload = {
    full_name: "Alex Runner",
    phone: "+234 801 234 5678",
    bvn: "12345678901",
    bank_code: "10987654321",
    account_number: "0123456789",
    account_name: "Alex Runner",
  };
  let forwarded;
  const response = await forwardRunnerApplicationRequest(
    createRequest("submit", payload),
    "submit",
    {
      supabase: createSupabase(),
      apiBaseUrl: "https://api.ers.example",
      isTrustedOrigin: () => true,
      fetcher: async (_url, init) => {
        forwarded = init;
        return Response.json({ success: true, message: "Application submitted." });
      },
    },
  );

  assert.deepEqual(JSON.parse(forwarded.body), payload);
  assert.equal(forwarded.headers.get("content-type"), "application/json");
  assert.equal(response.status, 200);
  assert.doesNotMatch(await response.text(), /customer-access-token|12345678901/);
});
