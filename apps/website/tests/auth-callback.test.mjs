import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { NextRequest } from "next/server.js";
import { handleAuthCallback } from "../lib/auth-callback.ts";
import { getAccountAccess } from "../lib/customer-profile.ts";

const user = {
  id: "authenticated-user",
  email: "person@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  user_metadata: {},
};

function createRequest(query = "code=valid-code") {
  return new NextRequest(`https://ers.example/auth/callback?${query}`);
}

function createDependencies({
  profile = { id: user.id, role: "client" },
  capabilities = { customer: true, runner: false },
  ensureError = null,
  exchangeError = null,
  verifyOtpError = null,
  getUserError = null,
  profileLookupError = null,
  runnerCapabilityError = null,
  runnerCapabilityData = capabilities.runner,
  runnerCapabilityThrows = false,
  callbackUser = user,
} = {}) {
  const calls = [];
  const query = {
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
      return { data: profile, error: profileLookupError };
    },
  };
  const supabase = {
    auth: {
      async exchangeCodeForSession(code) {
        calls.push(["exchangeCodeForSession", code]);
        if (exchangeError) throw exchangeError;
        return { error: null };
      },
      async verifyOtp(params) {
        calls.push(["verifyOtp", params]);
        if (verifyOtpError) return { error: verifyOtpError };
        return { error: null };
      },
      async getUser() {
        calls.push(["getUser"]);
        if (getUserError) throw getUserError;
        return { data: { user: callbackUser }, error: null };
      },
    },
    from(table) {
      calls.push(["from", table]);
      return query;
    },
    async rpc(name) {
      calls.push(["rpc", name]);
      if (runnerCapabilityThrows) throw new Error("private RPC request failure");
      return { data: runnerCapabilityData, error: runnerCapabilityError };
    },
  };

  return {
    calls,
    dependencies: {
      async createSupabaseServerClient(allowCookieWrites) {
        calls.push(["createSupabaseServerClient", allowCookieWrites]);
        return supabase;
      },
      async ensureCustomerProfile(client, authenticatedUser) {
        calls.push(["ensureCustomerProfile", client === supabase, authenticatedUser.id]);
        if (ensureError) throw ensureError;
        return profile;
      },
      async getAccountAccess(client, authenticatedUser) {
        calls.push(["getAccountAccess", client === supabase, authenticatedUser.id]);
        return { profile, capabilities };
      },
    },
  };
}

function location(response) {
  return new URL(response.headers.get("location"));
}

test("profile retrieval failure redirects to a controlled error before runner capability lookup", async () => {
  const { dependencies, calls } = createDependencies({
    profileLookupError: {
      message: "private profile database failure",
    },
  });
  dependencies.getAccountAccess = getAccountAccess;

  const response = await handleAuthCallback(createRequest(), dependencies);
  const redirect = location(response);

  assert.equal(redirect.pathname, "/login");
  assert.equal(redirect.searchParams.get("error"), "access");
  assert.doesNotMatch(redirect.href, /private profile database failure/);
  assert.equal(calls.some(([name]) => name === "rpc"), false);
});

test("approved Runner callback redirects application requests to the Runner workspace", async () => {
  const { dependencies } = createDependencies({
    profile: { id: user.id, role: "runner" },
    capabilities: { customer: true, runner: true },
  });

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Frunner%2Fapply"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/verify-email");
  assert.equal(location(response).searchParams.get("next"), "/runner");
});

test("customer profile provisioning failure redirects to a controlled profile error", async () => {
  const { dependencies } = createDependencies({
    ensureError: new Error("private provisioning details"),
  });

  test("Runner capability failure preserves the Customer application destination", async () => {
    const { dependencies } = createDependencies({
      runnerCapabilityError: { message: "private RPC function internals" },
    });
    dependencies.getAccountAccess = getAccountAccess;

    const response = await handleAuthCallback(
      createRequest("code=valid-code&next=%2Frunner%2Fapply"),
      dependencies,
    );

    assert.equal(location(response).pathname, "/verify-email");
    assert.equal(location(response).searchParams.get("next"), "/runner/apply");
  });

  const response = await handleAuthCallback(createRequest(), dependencies);
  const redirect = location(response);

  assert.equal(redirect.pathname, "/login");
  assert.equal(redirect.searchParams.get("error"), "profile");
  assert.doesNotMatch(redirect.href, /private provisioning details/);
});

test("runner capability RPC failure falls back to the customer workspace", async () => {
  const { dependencies, calls } = createDependencies({
    runnerCapabilityError: { message: "private RPC function internals" },
  });
  dependencies.getAccountAccess = getAccountAccess;

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Frunner"),
    dependencies,
  );
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("verified"), "1");
  assert.equal(redirect.searchParams.get("next"), "/customer");
  assert.doesNotMatch(redirect.href, /private RPC function internals/);
  assert.equal(calls.some(([name]) => name === "maybeSingle"), true);
  assert.equal(
    calls.some(
      ([name, rpcName]) =>
        name === "rpc" &&
        rpcName === "current_user_has_approved_runner_capability",
    ),
    true,
  );
});

test("malformed and rejected runner capability responses fall back to customer access", async () => {
  for (const options of [
    { runnerCapabilityData: "true" },
    { runnerCapabilityThrows: true },
  ]) {
    const { dependencies } = createDependencies(options);
    dependencies.getAccountAccess = getAccountAccess;

    const response = await handleAuthCallback(
      createRequest("code=valid-code&next=%2Frunner%2Fapply"),
      dependencies,
    );
    const redirect = location(response);

    assert.equal(redirect.pathname, "/verify-email");
    assert.equal(redirect.searchParams.get("next"), "/runner/apply");
    assert.doesNotMatch(redirect.href, /private RPC request failure/);
  }
});

test("session exchange exceptions redirect to a controlled verification error", async () => {
  const { dependencies } = createDependencies({
    exchangeError: new Error("private session exchange details"),
  });

  const response = await handleAuthCallback(createRequest(), dependencies);
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("error"), "link");
  assert.doesNotMatch(redirect.href, /private session exchange details/);
});

test("user retrieval exceptions redirect to a controlled verification error", async () => {
  const { dependencies, calls } = createDependencies({
    getUserError: new Error("private user lookup details"),
  });

  const response = await handleAuthCallback(createRequest(), dependencies);
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("error"), "link");
  assert.doesNotMatch(redirect.href, /private user lookup details/);
  assert.equal(calls.some(([name]) => name === "ensureCustomerProfile"), false);
});

test("successful customer callback confirms verification and offers the authorized workspace", async () => {
  const { dependencies, calls } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Fcustomer"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/verify-email");
  assert.equal(location(response).searchParams.get("verified"), "1");
  assert.equal(location(response).searchParams.get("next"), "/customer");
  assert.deepEqual(calls.slice(0, 3), [
    ["createSupabaseServerClient", true],
    ["exchangeCodeForSession", "valid-code"],
    ["getUser"],
  ]);
});

test("customer callback can preserve the Runner application destination", async () => {
  const { dependencies } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Frunner%2Fapply"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/verify-email");
  assert.equal(location(response).searchParams.get("next"), "/runner/apply");
});

test("successful approved-runner callback retains the authorized runner destination", async () => {
  const { dependencies } = createDependencies({
    profile: { id: user.id, role: "runner" },
    capabilities: { customer: true, runner: true },
  });

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Frunner"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/verify-email");
  assert.equal(location(response).searchParams.get("next"), "/runner");
});

test("unauthorized requested workspace falls back to the available workspace", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: true, runner: false },
  });

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Frunner"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/verify-email");
  assert.equal(location(response).searchParams.get("next"), "/customer");
});

test("token hash verification uses the server Auth method and strips token material", async () => {
  const { dependencies, calls } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("token_hash=secret-token-hash&type=signup&next=%2Fcustomer"),
    dependencies,
  );
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("verified"), "1");
  assert.equal(redirect.searchParams.get("next"), "/customer");
  assert.doesNotMatch(redirect.href, /secret-token-hash/);
  assert.deepEqual(calls.slice(0, 3), [
    ["createSupabaseServerClient", true],
    ["verifyOtp", { token_hash: "secret-token-hash", type: "signup" }],
    ["getUser"],
  ]);
});

test("unsupported token-hash verification types are rejected before Auth calls", async () => {
  const { dependencies, calls } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("token_hash=secret-token-hash&type=recovery"),
    dependencies,
  );
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("error"), "link");
  assert.equal(calls.length, 0);
});

test("token-hash verification failures are controlled and do not expose Auth details", async () => {
  const { dependencies, calls } = createDependencies({
    verifyOtpError: new Error("private expired token details"),
  });

  const response = await handleAuthCallback(
    createRequest("token_hash=expired-token&type=signup"),
    dependencies,
  );
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("error"), "link");
  assert.doesNotMatch(redirect.href, /private expired token details|expired-token/);
  assert.equal(calls.some(([name]) => name === "getUser"), false);
});

test("external callback redirects are rejected in favor of a local workspace", async () => {
  const { dependencies } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=https%3A%2F%2Fattacker.example"),
    dependencies,
  );
  const redirect = location(response);

  assert.equal(redirect.origin, "https://ers.example");
  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("next"), "/customer");
});

test("password recovery keeps its safe local reset destination", async () => {
  const { dependencies } = createDependencies();

  const response = await handleAuthCallback(
    createRequest("code=valid-code&next=%2Freset-password"),
    dependencies,
  );

  assert.equal(location(response).pathname, "/reset-password");
});

test("unverified callback users are rejected before profile provisioning or capability resolution", async () => {
  const { dependencies, calls } = createDependencies({
    callbackUser: { ...user, email_confirmed_at: null },
  });

  const response = await handleAuthCallback(createRequest(), dependencies);
  const redirect = location(response);

  assert.equal(redirect.pathname, "/verify-email");
  assert.equal(redirect.searchParams.get("error"), "link");
  assert.equal(calls.some(([name]) => name === "ensureCustomerProfile"), false);
  assert.equal(calls.some(([name]) => name === "getAccountAccess"), false);
});

test("callback route wires the real callback dependencies", async () => {
  const source = await readFile(
    new URL("../app/auth/callback/route.ts", import.meta.url),
    "utf8",
  );

  assert.match(source, /import \{ handleAuthCallback \} from "\.\.\/\.\.\/\.\.\/lib\/auth-callback"/);
  assert.match(source, /import \{\s*getAccountAccess,\s*ensureCustomerProfile,\s*\} from "\.\.\/\.\.\/\.\.\/lib\/customer-profile"/);
  assert.match(source, /import \{ createSupabaseServerClient \} from "\.\.\/\.\.\/\.\.\/lib\/supabase\/server"/);
  assert.match(
    source,
    /return handleAuthCallback\(request,\s*\{\s*createSupabaseServerClient,\s*ensureCustomerProfile,\s*getAccountAccess,\s*\}\)/,
  );
});
