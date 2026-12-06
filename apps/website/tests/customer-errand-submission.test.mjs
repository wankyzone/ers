import assert from "node:assert/strict";
import test from "node:test";
import {
  parseCustomerErrandPayload,
  submitCustomerErrand,
} from "../lib/customer-errand-submission.ts";

const payload = {
  title: "Grocery pickup",
  description: "Pick up groceries",
  pickup_location: "12 Main Street",
  delivery_location: "9 Oak Avenue",
  additional_instructions: "Call on arrival",
  price: 2500,
};

function createSupabase({
  user = { id: "customer-1", email_confirmed_at: "2026-01-01T00:00:00Z" },
  profile = { id: "customer-1", role: "client" },
  session = {
    user: { id: "customer-1" },
    access_token: "customer-access-token",
  },
} = {}) {
  const calls = [];
  return {
    calls,
    auth: {
      getUser: async () => ({ data: { user }, error: null }),
      getSession: async () => ({ data: { session }, error: null }),
    },
    rpc: async (name) => {
      assert.equal(name, "current_user_has_approved_runner_capability");
      calls.push(["rpc", name]);
      return { data: false, error: null };
    },
    from(table) {
      calls.push(["from", table]);
      return {
        select() {
          return this;
        },
        eq(column, value) {
          calls.push(["eq", column, value]);
          return this;
        },
        maybeSingle: async () => ({ data: profile, error: null }),
      };
    },
  };
}

function createRequest(body = payload, headers = {}) {
  return new Request("https://ers.example/api/errands", {
    method: "POST",
    headers: {
      origin: "https://ers.example",
      host: "ers.example",
      "content-type": "application/json",
      "Idempotency-Key": "create-errand-1",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

test("validates and normalizes the website errand payload", () => {
  const parsed = parseCustomerErrandPayload({
    ...payload,
    title: " Grocery pickup ",
    additional_instructions: " ",
  });

  assert.deepEqual(parsed, {
    success: true,
    payload: { ...payload, title: "Grocery pickup", additional_instructions: null },
  });
  assert.equal(
    parseCustomerErrandPayload({ ...payload, price: 1.5 }).success,
    false,
  );
  assert.equal(
    parseCustomerErrandPayload({ ...payload, client_id: "attacker" }).success,
    false,
  );
});

test("forwards the verified customer's bearer token and idempotency key server-side", async () => {
  const supabase = createSupabase();
  let upstreamRequest;
  const response = await submitCustomerErrand(createRequest(), {
    supabase,
    apiBaseUrl: "https://api.ers.example",
    isTrustedOrigin: () => true,
    fetcher: async (url, init) => {
      upstreamRequest = { url: String(url), init };
      return Response.json(
        { id: "errand-1", client_id: "customer-1", status: "created" },
        { status: 201 },
      );
    },
  });

  assert.equal(response.status, 201);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(upstreamRequest.url, "https://api.ers.example/api/errands");
  assert.equal(
    upstreamRequest.init.headers.Authorization,
    "Bearer customer-access-token",
  );
  assert.equal(upstreamRequest.init.headers["Idempotency-Key"], "create-errand-1");
  assert.deepEqual(JSON.parse(upstreamRequest.init.body), payload);
  const responseBody = await response.clone().text();
  assert.doesNotMatch(responseBody, /customer-access-token/);
  assert.equal((await response.json()).id, "errand-1");
});

test("rejects untrusted origins, missing idempotency keys, and mismatched sessions", async () => {
  const untrusted = await submitCustomerErrand(createRequest(), {
    supabase: createSupabase(),
    apiBaseUrl: "https://api.ers.example",
    isTrustedOrigin: () => false,
    fetcher: async () => assert.fail("must not call the errand API"),
  });
  assert.equal(untrusted.status, 403);

  const missingKey = await submitCustomerErrand(
    createRequest(payload, { "Idempotency-Key": "" }),
    {
      supabase: createSupabase(),
      apiBaseUrl: "https://api.ers.example",
      isTrustedOrigin: () => true,
      fetcher: async () => assert.fail("must not call the errand API"),
    },
  );
  assert.equal(missingKey.status, 400);

  const mismatchedSession = await submitCustomerErrand(createRequest(), {
    supabase: createSupabase({
      session: {
        user: { id: "different-customer" },
        access_token: "not-the-customers-token",
      },
    }),
    apiBaseUrl: "https://api.ers.example",
    isTrustedOrigin: () => true,
    fetcher: async () => assert.fail("must not call the errand API"),
  });
  assert.equal(mismatchedSession.status, 401);
});
