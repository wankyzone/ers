import assert from "node:assert/strict";
import test from "node:test";
import { getWorkspaceAccessResponse } from "../lib/workspace-access-response.ts";

function createDependencies({
  user = { id: "workspace-user" },
  capabilities,
  status = "authenticated",
}) {
  const supabase = { id: "test-supabase-client" };
  return {
    async createSupabaseServerClient() {
      return supabase;
    },
    async getSignedInAccountAccess(client) {
      assert.equal(client, supabase);
      return {
        user,
        capabilities,
        status,
        code: status === "access_denied" ? "WORKSPACE_ACCESS_DENIED" : null,
      };
    },
  };
}

async function assertResponse(response, status, body) {
  assert.equal(response.status, status);
  assert.deepEqual(await response.json(), body);
  assert.equal(response.headers.get("cache-control"), "no-store");
}

test("customer-only capability returns the customer workspace", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      capabilities: { customer: true, runner: false },
    }),
  );

  await assertResponse(response, 200, {
    workspaces: ["/customer"],
    defaultWorkspace: "/customer",
  });
});

test("runner verification outage still returns customer access without runner access", async () => {
  const dependencies = createDependencies({
    capabilities: { customer: true, runner: false },
    status: "capability_unavailable",
  });

  await assertResponse(
    await getWorkspaceAccessResponse(dependencies),
    200,
    {
      workspaces: ["/customer"],
      defaultWorkspace: "/customer",
    },
  );
});

test("dual capability returns both workspaces and defaults to customer", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      capabilities: { customer: true, runner: true },
    }),
  );

  await assertResponse(response, 200, {
    workspaces: ["/customer", "/runner"],
    defaultWorkspace: "/customer",
  });
});

test("runner-only capability returns the runner workspace", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      capabilities: { customer: false, runner: true },
    }),
  );

  await assertResponse(response, 200, {
    workspaces: ["/runner"],
    defaultWorkspace: "/runner",
  });
});

test("authenticated user without workspace capabilities receives 403", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      capabilities: { customer: false, runner: false },
      status: "access_denied",
    }),
  );

  await assertResponse(response, 403, {
    error: "This account does not have workspace access.",
    code: "WORKSPACE_ACCESS_DENIED",
  });
});

test("missing or unverified authenticated user receives 401", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      user: null,
      capabilities: { customer: false, runner: false },
    }),
  );

  await assertResponse(response, 401, {
    error: "Invalid or expired access token.",
    code: "INVALID_ACCESS_TOKEN",
  });

  test("authentication status policy distinguishes 401, 403 and 503", async () => {
    const unverified = createDependencies({
      user: null,
      capabilities: { customer: false, runner: false },
    });
    unverified.getSignedInAccountAccess = async () => ({
      user: null,
      profile: null,
      capabilities: { customer: false, runner: false },
      status: "email_not_verified",
      code: "EMAIL_NOT_VERIFIED",
    });
    await assertResponse(await getWorkspaceAccessResponse(unverified), 403, {
      error: "Email verification is required.",
      code: "EMAIL_NOT_VERIFIED",
    });

    const missingProfile = createDependencies({
      user: null,
      capabilities: { customer: false, runner: false },
    });
    missingProfile.getSignedInAccountAccess = async () => ({
      user: null,
      profile: null,
      capabilities: { customer: false, runner: false },
      status: "profile_missing",
      code: "APPLICATION_PROFILE_MISSING",
    });
    await assertResponse(await getWorkspaceAccessResponse(missingProfile), 403, {
      error: "Application user not found.",
      code: "APPLICATION_PROFILE_MISSING",
    });

    const unavailable = createDependencies({
      user: null,
      capabilities: { customer: false, runner: false },
    });
    unavailable.getSignedInAccountAccess = async () => ({
      user: null,
      profile: null,
      capabilities: { customer: false, runner: false },
      status: "service_unavailable",
      code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
    });
    await assertResponse(await getWorkspaceAccessResponse(unavailable), 503, {
      error: "Authentication service unavailable.",
      code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
    });
  });
});

test("workspace capability data cannot grant access without a verified user", async () => {
  const response = await getWorkspaceAccessResponse(
    createDependencies({
      user: null,
      capabilities: { customer: true, runner: true },
    }),
  );

  await assertResponse(response, 401, {
    error: "Invalid or expired access token.",
    code: "INVALID_ACCESS_TOKEN",
  });
});

test("capability-resolution failure returns a controlled no-store 503", async (t) => {
  t.mock.method(console, "error", () => {});

  const dependencies = createDependencies({
    capabilities: { customer: true, runner: false },
  });
  dependencies.getSignedInAccountAccess = async () => {
    throw new Error("private database and RPC details");
  };

  const response = await getWorkspaceAccessResponse(dependencies);

  await assertResponse(response, 503, {
    error: "Account access is temporarily unavailable.",
  });
});

test("Supabase client initialization failure returns a controlled no-store 503", async (t) => {
  t.mock.method(console, "error", () => {});

  const response = await getWorkspaceAccessResponse({
    async createSupabaseServerClient() {
      throw new Error("private Supabase configuration details");
    },
    async getSignedInAccountAccess() {
      assert.fail("account access must not run when client initialization fails");
    },
  });

  await assertResponse(response, 503, {
    error: "Account access is temporarily unavailable.",
  });
});
