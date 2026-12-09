import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getWorkspaceLayoutDecision,
  resolveWorkspacePageAccess,
} from "../lib/workspace-page-access.ts";

function createDependencies({
  user = { id: "workspace-user" },
  capabilities = { customer: true, runner: false },
  status = user ? "authenticated" : "invalid_authentication",
  createError = null,
  accessError = null,
} = {}) {
  const calls = [];

  return {
    calls,
    dependencies: {
      async createSupabaseServerClient() {
        calls.push("createSupabaseServerClient");
        if (createError) throw createError;
        return { id: "supabase-client" };
      },
      async getSignedInAccountAccess(client) {
        calls.push(["getSignedInAccountAccess", client.id]);
        if (accessError) throw accessError;
        return {
          user,
          profile: user ? { id: user.id } : null,
          capabilities,
          status,
          code: null,
        };
      },
    },
  };
}

test("unauthenticated users are sent to login", async () => {
  const { dependencies } = createDependencies({
    user: null,
    status: "invalid_authentication",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "unauthenticated",
  });
});

test("unverified users are distinguished from unauthenticated users", async () => {
  const { dependencies } = createDependencies({
    user: null,
    status: "email_not_verified",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "email-not-verified",
  });
});

test("missing profiles are distinguished from workspace access denial", async () => {
  const { dependencies } = createDependencies({
    user: null,
    status: "profile_missing",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "profile-missing",
  });
});

test("customer-only accounts redirect to the customer workspace", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: true, runner: false },
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "redirect",
    destination: "/customer",
  });
});

test("customer access remains available and becomes the default when runner verification is unavailable", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: true, runner: false },
    status: "capability_unavailable",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies, "capability"), {
    kind: "redirect",
    destination: "/customer",
  });
});

test("approved runner accounts with both capabilities default to customer", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: true, runner: true },
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "redirect",
    destination: "/customer",
  });
});

test("runner-only capability redirects to the runner workspace", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: false, runner: true },
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "redirect",
    destination: "/runner",
  });
});

test("accounts without workspace capabilities remain on the access-unavailable page", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: false, runner: false },
    status: "access_denied",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "no-access",
    requestedError: false,
  });
});

test("direct access fallback query is represented as an access denial", async () => {
  const { dependencies } = createDependencies({
    capabilities: { customer: false, runner: false },
    status: "access_denied",
  });

  assert.deepEqual(
    await resolveWorkspacePageAccess(dependencies, "access"),
    { kind: "no-access", requestedError: true },
  );
});

test("layout decisions only allow the requested capability", () => {
  const user = { id: "workspace-user" };
  const customerOnly = {
    user,
    profile: { id: user.id },
    capabilities: { customer: true, runner: false },
    status: "authenticated",
    code: null,
  };
  assert.equal(
    getWorkspaceLayoutDecision(customerOnly, "customer").kind,
    "allow",
  );
  assert.deepEqual(
    getWorkspaceLayoutDecision(customerOnly, "runner"),
    { kind: "redirect", destination: "/customer" },
  );

  const dual = {
    ...customerOnly,
    capabilities: { customer: true, runner: true },
  };
  assert.equal(getWorkspaceLayoutDecision(dual, "runner").kind, "allow");

  const denied = {
    ...customerOnly,
    capabilities: { customer: false, runner: false },
    status: "access_denied",
    user: null,
  };
  assert.deepEqual(getWorkspaceLayoutDecision(denied, "runner"), {
    kind: "redirect",
    destination: "/workspace?error=access",
  });
});

test("layout decisions preserve distinct authentication and service failures", () => {
  const denied = {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    code: null,
  };
  assert.deepEqual(
    getWorkspaceLayoutDecision(
      { ...denied, status: "invalid_authentication" },
      "customer",
    ),
    { kind: "redirect", destination: "/login?next=/customer" },
  );
  assert.deepEqual(
    getWorkspaceLayoutDecision(
      { ...denied, status: "email_not_verified" },
      "runner",
    ),
    { kind: "redirect", destination: "/verify-email?next=/runner" },
  );
  assert.deepEqual(
    getWorkspaceLayoutDecision(
      { ...denied, status: "profile_missing" },
      "customer",
    ),
    { kind: "redirect", destination: "/workspace?error=profile" },
  );
  assert.deepEqual(
    getWorkspaceLayoutDecision(
      { ...denied, status: "service_unavailable" },
      "customer",
    ),
    { kind: "redirect", destination: "/workspace?error=unavailable" },
  );
});

test("degraded runner verification allows only the customer workspace", () => {
  const user = { id: "workspace-user" };
  const degraded = {
    user,
    profile: { id: user.id },
    capabilities: { customer: true, runner: false },
    status: "capability_unavailable",
    code: "CAPABILITY_SERVICE_UNAVAILABLE",
  };

  assert.equal(getWorkspaceLayoutDecision(degraded, "customer").kind, "allow");
  assert.deepEqual(getWorkspaceLayoutDecision(degraded, "runner"), {
    kind: "redirect",
    destination: "/workspace?error=capability",
  });
});

test("customer layout warns only when runner capability verification is unavailable", async () => {
  const layout = await readFile(
    new URL("../app/customer/layout.tsx", import.meta.url),
    "utf8",
  );

  assert.match(
    layout,
    /decision\.access\.status === "capability_unavailable"[\s\S]*?role="status"[\s\S]*?Runner access could not be verified/,
  );
  assert.match(layout, /Your customer workspace remains available/);
});

test("runner layout gates every nested runner route through the runner capability decision", async () => {
  const layout = await readFile(
    new URL("../app/runner/layout.tsx", import.meta.url),
    "utf8",
  );

  assert.match(layout, /requireWorkspaceUser\(supabase, "runner"\)/);
  assert.match(layout, /getWorkspaceLayoutDecision\(access, "runner"\)/);
  assert.match(layout, /if \(decision\.kind === "redirect"\) redirect\(decision\.destination\)/);
  assert.match(layout, /<RunnerSectionNavigation \/>[\s\S]*?\{children\}/);
});

test("capability service failures produce a temporary error without an access denial", async () => {
  const { dependencies } = createDependencies({
    user: null,
    capabilities: { customer: false, runner: false },
    status: "service_unavailable",
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies, "access"), {
    kind: "temporary-error",
  });
});

test("Supabase initialization failure produces a controlled temporary error", async (t) => {
  t.mock.method(console, "error", () => {});
  const { dependencies, calls } = createDependencies({
    createError: new Error("private Supabase initialization details"),
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "temporary-error",
  });
  assert.deepEqual(calls, ["createSupabaseServerClient"]);
});

test("capability-resolution failure produces a temporary error without redirecting", async (t) => {
  t.mock.method(console, "error", () => {});
  const { dependencies } = createDependencies({
    accessError: new Error("private database and RPC details"),
  });

  assert.deepEqual(await resolveWorkspacePageAccess(dependencies), {
    kind: "temporary-error",
  });
});
