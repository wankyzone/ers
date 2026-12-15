import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getAvailableWorkspacePaths,
  getDefaultWorkspacePath,
  getLoginErrorMessage,
  getVerificationResendMessage,
  getSafeAuthRedirectPath,
  getWorkspaceRedirectPath,
  getVerificationResendState,
  getSignupOutcome,
  isEmailConfirmationRequired,
  resendCustomerVerification,
  requestCustomerPasswordReset,
  signInCustomer,
  signOutCustomer,
  signUpCustomer,
  updateCustomerPassword,
} from "../lib/customer-auth.ts";
import {
  validateCustomerLogin,
  validateCustomerSignup,
  validatePasswordRecovery,
  validatePasswordReset,
} from "../lib/customer-auth-validation.ts";
import {
  ensureCustomerProfile,
  getAccountAccess,
  getCustomerProfile,
  getSignedInAccountAccess,
  isEmailVerified,
  isCustomerRole,
  requireCustomerUser,
  requireWorkspaceUser,
  updateCustomerProfileName,
} from "../lib/customer-profile.ts";
import { getWorkspaceLayoutDecision } from "../lib/workspace-page-access.ts";
import { proxy } from "../proxy.ts";
import { NextRequest } from "next/server.js";

function createProfileClient({
  user,
  profile,
  runnerCapability = false,
  runnerCapabilityError = null,
  runnerCapabilityThrows = false,
  authError = null,
  omitAuthUser = false,
}) {
  let currentProfile = profile;
  const lookups = [];
  const selections = [];
  const inserts = [];
  const updates = [];
  const rpcCalls = [];
  const query = {
    select(columns) {
      selections.push(columns);
      return this;
    },
    eq(field, value) {
      lookups.push({ field, value });
      return this;
    },
    async maybeSingle() {
      return { data: currentProfile, error: null };
    },
    async insert(values) {
      inserts.push(values);
      currentProfile = { ...values, email: null };
      return { data: null, error: null };
    },
    update(values) {
      updates.push(values);
      return this;
    },
    async single() {
      return { data: currentProfile, error: null };
    },
  };

  return {
    lookups,
    selections,
    inserts,
    updates,
    rpcCalls,
    auth: {
      async getUser() {
        return {
          data: omitAuthUser ? { user: null } : { user },
          error: authError,
        };
      },
    },
    async rpc(name) {
      rpcCalls.push(name);
      if (runnerCapabilityThrows) throw new Error("RPC request rejected");
      return { data: runnerCapability, error: runnerCapabilityError };
    },
    from(table) {
      assert.equal(table, "profiles");
      return query;
    },
  };
}

test("customer signup validates fields and does not assign a role", async () => {
  assert.equal(
    validateCustomerSignup({
      fullName: "Ada Example",
      email: " ADA@example.com ",
      password: "a-secure-password",
      confirmPassword: "a-secure-password",
    }),
    null,
  );
  assert.match(
    validateCustomerSignup({
      fullName: "A",
      email: "not-an-email",
      password: "short",
      confirmPassword: "different",
    }),
    /name between 2 and 100/i,
  );

  let signupInput;
  await signUpCustomer(
    {
      async signUp(input) {
        signupInput = input;
        return { data: { user: {}, session: null }, error: null };
      },
    },
    {
      email: "ada@example.com",
      password: "a-secure-password",
      fullName: "Ada Example",
      emailRedirectTo: "https://ers.example/auth/callback?next=/customer",
    },
  );
  assert.deepEqual(signupInput.options.data, { full_name: "Ada Example" });
  assert.equal("role" in signupInput.options.data, false);
  assert.equal(getSignupOutcome(null, true, true), "authenticated");
  assert.equal(getSignupOutcome(null, true, false), "verification-required");
  assert.equal(getSignupOutcome(null, false, false), "verification-required");
});

test("duplicate registration and email verification use enumeration-safe outcomes", () => {
  assert.equal(
    getSignupOutcome({ message: "User already registered" }, false, false),
    "verification-required",
  );
  assert.equal(getSignupOutcome({ message: "Unexpected provider error" }, false, false), "error");
});

test("signup page copy changes without replacing its existing visual classes", async () => {
  const source = await readFile(
    new URL("../app/signup/page.tsx", import.meta.url),
    "utf8",
  );

  assert.match(source, /Everyday, made easier/);
  assert.doesNotMatch(source, /Built for Nigeria/i);
  assert.match(source, /font-bold uppercase tracking-\[0\.2em\] text-\[#68e992\]/);
});

test("verification success is confirmed server-side and offers sign-out to login", async () => {
  const pageSource = await readFile(
    new URL("../app/verify-email/page.tsx", import.meta.url),
    "utf8",
  );
  const signOutSource = await readFile(
    new URL("../app/customer/sign-out.tsx", import.meta.url),
    "utf8",
  );

  assert.match(pageSource, /createSupabaseServerClient\(\)/);
  assert.match(pageSource, /isEmailVerified\(data\.user\)/);
  assert.match(pageSource, /<CustomerSignOut redirectTo="\/login" \/>/);
  assert.match(signOutSource, /router\.replace\(redirectTo\)/);
});

test("customer login validates input and uses generic credential errors", async () => {
  assert.equal(
    validateCustomerLogin({ email: "customer@example.com", password: "eightchars" }),
    null,
  );
  assert.match(
    validateCustomerLogin({ email: "invalid", password: "short" }),
    /valid email/i,
  );
  assert.equal(getLoginErrorMessage("Invalid login credentials"), "Email or password is incorrect.");
  assert.equal(getLoginErrorMessage("Email not confirmed"), "Verify your email before signing in.");
  assert.equal(isEmailConfirmationRequired("Email not confirmed"), true);
  assert.equal(isEmailConfirmationRequired("Invalid login credentials"), false);

  let credentials;
  await signInCustomer(
    {
      async signInWithPassword(input) {
        credentials = input;
        return { data: { user: {}, session: {} }, error: null };
      },
    },
    "customer@example.com",
    "eightchars",
  );
  assert.deepEqual(credentials, {
    email: "customer@example.com",
    password: "eightchars",
  });
});

test("verification resend uses the signup flow and maps rate limits without provider details", async () => {
  let resendInput;
  const result = await resendCustomerVerification(
    {
      async resend(input) {
        resendInput = input;
        return { data: {}, error: null };
      },
    },
    "person@example.com",
    "https://ers.example/auth/callback",
  );

  assert.deepEqual(resendInput, {
    type: "signup",
    email: "person@example.com",
    options: { emailRedirectTo: "https://ers.example/auth/callback" },
  });
  assert.equal(getVerificationResendState(result.error), "success");
  assert.equal(
    getVerificationResendState({ status: 429, message: "private rate limit details" }),
    "rate-limited",
  );
  assert.equal(
    getVerificationResendState({ status: 500, message: "private provider details" }),
    "error",
  );
  assert.match(getVerificationResendMessage("success"), /If this address can receive/);
  assert.match(getVerificationResendMessage("rate-limited"), /wait before trying again/);
  assert.equal(
    getVerificationResendMessage("success"),
    getVerificationResendMessage("rate-limited"),
  );
  assert.equal(
    getVerificationResendMessage("success"),
    getVerificationResendMessage("error"),
  );
  assert.doesNotMatch(
    getVerificationResendMessage("error"),
    /private provider details/,
  );
});

test("password recovery and reset validate inputs and use Supabase auth methods", async () => {
  assert.equal(validatePasswordRecovery("person@example.com"), null);
  assert.match(validatePasswordRecovery("invalid"), /valid email/i);
  assert.equal(
    validatePasswordReset({ password: "new-password", confirmPassword: "new-password" }),
    null,
  );
  assert.match(
    validatePasswordReset({ password: "new-password", confirmPassword: "different" }),
    /do not match/i,
  );

  const calls = [];
  const auth = {
    async resetPasswordForEmail(...args) {
      calls.push(["recovery", ...args]);
      return { data: {}, error: null };
    },
    async updateUser(...args) {
      calls.push(["update", ...args]);
      return { data: {}, error: null };
    },
    async signOut(...args) {
      calls.push(["signout", ...args]);
      return { error: null };
    },
  };

  await requestCustomerPasswordReset(
    auth,
    "person@example.com",
    "https://ers.example/auth/callback?next=/reset-password",
  );
  await updateCustomerPassword(auth, "new-password");
  await signOutCustomer(auth);
  assert.deepEqual(calls, [
    [
      "recovery",
      "person@example.com",
      { redirectTo: "https://ers.example/auth/callback?next=/reset-password" },
    ],
    ["update", { password: "new-password" }],
    ["signout"],
  ]);
});

test("workspace redirects are local and dual-capability accounts default to customer", () => {
  const customer = { customer: true, runner: false };
  const runner = { customer: false, runner: true };
  const dual = { customer: true, runner: true };
  const none = { customer: false, runner: false };

  assert.deepEqual(getAvailableWorkspacePaths(customer), ["/customer"]);
  assert.deepEqual(getAvailableWorkspacePaths(runner), ["/runner"]);
  assert.deepEqual(getAvailableWorkspacePaths(dual), ["/customer", "/runner"]);
  assert.equal(getDefaultWorkspacePath(customer), "/customer");
  assert.equal(getDefaultWorkspacePath(runner), "/runner");
  assert.equal(getDefaultWorkspacePath(dual), "/customer");
  assert.equal(getDefaultWorkspacePath(none), null);
  assert.equal(getSafeAuthRedirectPath("/runner"), "/runner");
  assert.equal(getSafeAuthRedirectPath("/runner/apply"), "/runner/apply");
  assert.equal(getSafeAuthRedirectPath("/reset-password"), "/reset-password");
  assert.equal(getSafeAuthRedirectPath("https://attacker.example"), "/customer");
  assert.equal(getSafeAuthRedirectPath("//attacker.example"), "/customer");
});

test("post-auth workspace redirects preserve the application destination only for customers", () => {
  assert.equal(
    getWorkspaceRedirectPath(
      "/runner/apply",
      ["/customer"],
      "/customer",
    ),
    "/runner/apply",
  );
  assert.equal(
    getWorkspaceRedirectPath(
      "/runner/apply",
      ["/customer", "/runner"],
      "/customer",
    ),
    "/runner",
  );
  assert.equal(
    getWorkspaceRedirectPath("/runner", ["/customer"], "/customer"),
    "/customer",
  );
  assert.equal(
    getWorkspaceRedirectPath("/runner/apply", [], null),
    null,
  );
});

test("profile provisioning uses the authenticated ID and never trusts metadata roles", async () => {
  const user = {
    id: "authenticated-user-id",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: { full_name: "Person Example", role: "runner" },
  };
  const client = createProfileClient({ user, profile: null });
  const result = await ensureCustomerProfile(client, user);

  assert.equal(isEmailVerified(user), true);
  assert.equal(result.id, user.id);
  assert.deepEqual(result, {
    id: user.id,
    email: null,
    full_name: "Person Example",
    role: "client",
  });
  assert.equal(client.lookups[0].value, user.id);
  assert.deepEqual(client.selections, [
    "id, email, full_name, role",
    "id, email, full_name, role",
  ]);
  assert.deepEqual(client.inserts, [
    {
      id: user.id,
      full_name: "Person Example",
      role: "client",
    },
  ]);
});

test("existing customer profile retrieval selects and returns the complete customer shape", async () => {
  const user = {
    id: "existing-customer-id",
    email: "person@example.com",
    user_metadata: {},
  };
  const profile = {
    id: user.id,
    email: user.email,
    full_name: "Person Example",
    role: "client",
  };
  const client = createProfileClient({ user, profile });

  const result = await getCustomerProfile(client, user);

  assert.deepEqual(client.selections, ["id, email, full_name, role"]);
  assert.deepEqual(result, profile);
  assert.deepEqual(client.inserts, []);
});

test("customer profile updates are scoped to the authenticated user ID", async () => {
  const user = {
    id: "authenticated-user-id",
    email: "person@example.com",
    user_metadata: {},
  };
  const client = createProfileClient({
    user,
    profile: {
      id: user.id,
      email: user.email,
      full_name: "Old Name",
      role: "client",
    },
  });
  const { data, error } = await updateCustomerProfileName(
    client,
    user,
    "New Name",
  );

  assert.equal(error, null);
  assert.equal(data.id, user.id);
  assert.deepEqual(client.selections, ["id, email, full_name"]);
  assert.deepEqual(client.updates, [{ full_name: "New Name" }]);
  assert.equal(client.lookups.at(-1).value, user.id);
});

test("unauthenticated users and non-customer roles are denied customer access", async () => {
  const unauthenticated = createProfileClient({ user: null, profile: null });
  assert.deepEqual(await requireCustomerUser(unauthenticated), {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    status: "invalid_authentication",
    code: "INVALID_ACCESS_TOKEN",
  });
  assert.equal(unauthenticated.lookups.length, 0);

  const runner = createProfileClient({
    user: {
      id: "runner-user-id",
      email: "runner@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: {},
    },
    profile: {
      id: "runner-user-id",
      email: "runner@example.com",
      full_name: null,
      role: "runner",
    },
    runnerCapability: true,
  });
  assert.equal((await requireCustomerUser(runner)).user.id, "runner-user-id");
  assert.equal(isEmailVerified({ email_confirmed_at: "2026-01-01T00:00:00Z" }), true);
  assert.equal(isEmailVerified({ email_confirmed_at: null }), false);
  assert.equal(isCustomerRole("client"), true);
  assert.equal(isCustomerRole("runner"), true);
  assert.equal(isCustomerRole("admin"), false);
});

test("capability resolution retains customer access and rejects invalid runner state", async () => {
  const user = {
    id: "account-user-id",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const profile = {
    id: user.id,
    email: user.email,
    full_name: "Person Example",
    role: "client",
  };
  const approved = createProfileClient({
    user,
    profile,
    runnerCapability: true,
  });
  assert.deepEqual((await getAccountAccess(approved, user)).capabilities, {
    customer: true,
    runner: true,
  });
  assert.equal((await requireWorkspaceUser(approved, "customer")).user.id, user.id);
  assert.equal((await requireWorkspaceUser(approved, "runner")).user.id, user.id);

  const pending = createProfileClient({ user, profile });
  assert.equal((await requireWorkspaceUser(pending, "customer")).user.id, user.id);
  assert.equal((await requireWorkspaceUser(pending, "runner")).user, null);

  const verifiedButUnapprovedRunner = createProfileClient({
    user,
    profile: { ...profile, role: "runner" },
  });
  assert.deepEqual(
    (await getAccountAccess(verifiedButUnapprovedRunner, user)).capabilities,
    { customer: true, runner: false },
  );
  assert.equal(
    (await requireWorkspaceUser(verifiedButUnapprovedRunner, "runner")).user,
    null,
  );

  const missingProfile = createProfileClient({ user, profile: null });
  assert.equal((await requireWorkspaceUser(missingProfile, "customer")).user, null);
  assert.equal((await requireWorkspaceUser(missingProfile, "runner")).user, null);
  assert.equal(missingProfile.inserts.length, 0);

  const invalidRole = createProfileClient({
    user,
    profile: { ...profile, role: "admin" },
    runnerCapability: true,
  });
  assert.deepEqual((await getAccountAccess(invalidRole, user)).capabilities, {
    customer: false,
    runner: false,
  });
  assert.deepEqual(invalidRole.rpcCalls, []);

  const mismatchedProfile = createProfileClient({
    user,
    profile: { ...profile, id: "different-user-id" },
    runnerCapability: true,
  });
  assert.deepEqual(
    (await getAccountAccess(mismatchedProfile, user)).capabilities,
    { customer: false, runner: false },
  );
  assert.deepEqual(mismatchedProfile.rpcCalls, []);
});

test("runner capability lookup failures preserve customer access and fail closed for runners", async () => {
  const user = {
    id: "account-user-id",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const client = createProfileClient({
    user,
    profile: {
      id: user.id,
      email: user.email,
      full_name: null,
      role: "client",
    },
    runnerCapabilityError: { message: "RPC unavailable" },
  });

  const access = await getSignedInAccountAccess(client);
  assert.equal(access.user.id, user.id);
  assert.equal(access.status, "capability_unavailable");
  assert.deepEqual(access.capabilities, { customer: true, runner: false });

  const customer = await requireWorkspaceUser(client, "customer");
  assert.equal(customer.user.id, user.id);
  assert.equal(customer.status, "capability_unavailable");

  const runner = await requireWorkspaceUser(client, "runner");
  assert.equal(runner.user, null);
  assert.equal(runner.capabilities.runner, false);
  assert.equal(runner.status, "capability_unavailable");
});

test("malformed and rejected runner RPC responses never grant runner capability", async () => {
  const user = {
    id: "account-user-id",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const profile = {
    id: user.id,
    email: user.email,
    full_name: null,
    role: "client",
  };

  for (const client of [
    createProfileClient({ user, profile, runnerCapability: "true" }),
    createProfileClient({ user, profile, runnerCapabilityThrows: true }),
  ]) {
    const access = await getSignedInAccountAccess(client);
    assert.equal(access.status, "capability_unavailable");
    assert.deepEqual(access.capabilities, { customer: true, runner: false });
    assert.equal((await requireWorkspaceUser(client, "runner")).user, null);
  }
});

test("successful runner RPC results drive workspace layouts and available workspace links", async () => {
  const user = {
    id: "account-user-id",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const profile = {
    id: user.id,
    email: user.email,
    full_name: null,
    role: "client",
  };

  const customerOnly = createProfileClient({ user, profile });
  const customerAccess = await getSignedInAccountAccess(customerOnly);
  assert.equal(customerAccess.status, "authenticated");
  assert.deepEqual(getAvailableWorkspacePaths(customerAccess.capabilities), [
    "/customer",
  ]);
  assert.equal(
    getWorkspaceLayoutDecision(customerAccess, "runner").kind,
    "redirect",
  );

  const approvedRunner = createProfileClient({
    user,
    profile,
    runnerCapability: true,
  });
  const dualAccess = await getSignedInAccountAccess(approvedRunner);
  assert.equal(dualAccess.status, "authenticated");
  assert.deepEqual(getAvailableWorkspacePaths(dualAccess.capabilities), [
    "/customer",
    "/runner",
  ]);
  assert.equal(getWorkspaceLayoutDecision(dualAccess, "runner").kind, "allow");
});

test("authentication failures map to 401, 403, and 503 access states", async () => {
  const invalid = createProfileClient({
    user: null,
    profile: null,
    authError: { code: "bad_jwt", name: "AuthInvalidJwtError" },
  });
  assert.deepEqual(await getSignedInAccountAccess(invalid), {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    status: "invalid_authentication",
    code: "INVALID_ACCESS_TOKEN",
  });

  const providerFailure = createProfileClient({
    user: null,
    profile: null,
    authError: { code: "unexpected_failure", name: "AuthUnknownError" },
  });
  assert.deepEqual(await getSignedInAccountAccess(providerFailure), {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    status: "service_unavailable",
    code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
  });

  const missingProfile = createProfileClient({
    user: {
      id: "verified-user",
      email: "person@example.com",
      email_confirmed_at: "2026-01-01T00:00:00Z",
      user_metadata: {},
    },
    profile: null,
  });
  assert.deepEqual(await getSignedInAccountAccess(missingProfile), {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    status: "profile_missing",
    code: "APPLICATION_PROFILE_MISSING",
  });

  const invalidRoleUser = {
    id: "invalid-role-user",
    email: "person@example.com",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
  };
  const invalidRole = createProfileClient({
    user: invalidRoleUser,
    profile: {
      id: invalidRoleUser.id,
      email: invalidRoleUser.email,
      full_name: null,
      role: "admin",
    },
  });
  assert.deepEqual(await getSignedInAccountAccess(invalidRole), {
    user: invalidRoleUser,
    profile: {
      id: invalidRoleUser.id,
      email: invalidRoleUser.email,
      full_name: null,
      role: "admin",
    },
    capabilities: { customer: false, runner: false },
    status: "access_denied",
    code: "WORKSPACE_ACCESS_DENIED",
  });
});

test("unverified Auth users receive no profile or workspace capabilities", async () => {
  const user = {
    id: "unverified-user",
    email: "person@example.com",
    email_confirmed_at: null,
    user_metadata: {},
  };
  const client = createProfileClient({
    user,
    profile: {
      id: user.id,
      email: user.email,
      full_name: null,
      role: "runner",
    },
    runnerCapability: true,
  });

  assert.deepEqual(await getSignedInAccountAccess(client), {
    user: null,
    profile: null,
    capabilities: { customer: false, runner: false },
    status: "email_not_verified",
    code: "EMAIL_NOT_VERIFIED",
  });
  assert.equal(client.lookups.length, 0);
  assert.equal(client.rpcCalls.length, 0);
});

test("workspace proxy checks authentication and verification without role-based capability decisions", async (t) => {
  const originalUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const originalKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://unit-test.supabase.co";
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "unit-test-anon-key";

  t.after(() => {
    if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    else process.env.NEXT_PUBLIC_SUPABASE_URL = originalUrl;
    if (originalKey === undefined) delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    else process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = originalKey;
  });

  const unauthenticated = await proxy(
    new NextRequest("https://ers.example/customer"),
  );
  assert.equal(unauthenticated.status, 307);
  assert.equal(new URL(unauthenticated.headers.get("location")).pathname, "/login");
  assert.equal(
    new URL(unauthenticated.headers.get("location")).searchParams.get("next"),
    "/customer",
  );

  const user = {
    id: "customer-user-id",
    email: "customer@example.com",
    app_metadata: { provider: "email", providers: ["email"] },
    user_metadata: {},
    email_confirmed_at: "2026-01-01T00:00:00Z",
    aud: "authenticated",
    created_at: new Date().toISOString(),
  };
  const makeSessionCookie = (sessionUser) =>
    `base64-${Buffer.from(
      JSON.stringify({
      access_token: "unit-test-access-token",
      refresh_token: "unit-test-refresh-token",
      token_type: "bearer",
      expires_in: 3600,
      expires_at: Math.floor(Date.now() / 1000) + 3600,
        user: sessionUser,
      }),
    ).toString("base64url")}`;

  const runForPath = async (path, sessionUser = user) => {
    const fetchCalls = [];
    t.mock.method(globalThis, "fetch", async (input) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      fetchCalls.push(url.pathname);
      if (url.pathname === "/auth/v1/user") return Response.json(sessionUser);
      assert.fail(`Unexpected auth request: ${url.pathname}`);
    });

    const request = new NextRequest(`https://ers.example${path}`);
    request.cookies.set(
      "sb-unit-test-auth-token",
      makeSessionCookie(sessionUser),
    );
    const response = await proxy(request);
    t.mock.restoreAll();
    return { response, fetchCalls };
  };

  const { response: customerResponse } = await runForPath("/customer");
  assert.equal(customerResponse.status, 200);
  assert.equal(customerResponse.headers.get("x-middleware-next"), "1");

  const runnerAccount = {
    ...user,
    user_metadata: { role: "runner" },
  };
  const { response: runnerResponse, fetchCalls } = await runForPath(
    "/runner",
    runnerAccount,
  );
  assert.equal(runnerResponse.status, 200);
  assert.equal(runnerResponse.headers.get("x-middleware-next"), "1");
  assert.deepEqual(fetchCalls, ["/auth/v1/user"]);

  const { response: verificationResult } = await runForPath(
    "/verify-email?verified=1&next=/runner",
  );
  assert.equal(verificationResult.status, 200);
  assert.equal(verificationResult.headers.get("x-middleware-next"), "1");

  const { response: alreadyVerified } = await runForPath("/verify-email");
  assert.equal(alreadyVerified.status, 307);
  assert.equal(
    new URL(alreadyVerified.headers.get("location")).pathname,
    "/workspace",
  );

  const unauthenticatedRunner = await proxy(
    new NextRequest("https://ers.example/runner"),
  );
  assert.equal(unauthenticatedRunner.status, 307);
  assert.equal(
    new URL(unauthenticatedRunner.headers.get("location")).searchParams.get("next"),
    "/runner",
  );

  const unverifiedUser = {
    ...user,
    email_confirmed_at: null,
  };
  const { response: unverifiedResponse } = await runForPath(
    "/runner",
    unverifiedUser,
  );
  assert.equal(unverifiedResponse.status, 307);
  assert.equal(
    new URL(unverifiedResponse.headers.get("location")).pathname,
    "/verify-email",
  );
  assert.equal(
    new URL(unverifiedResponse.headers.get("location")).searchParams.get("next"),
    "/runner",
  );
});

test("customer profile migration prevents role escalation and scopes self access", async () => {
  const migration = await readFile(
    new URL("../supabase/migrations/20261122111500_customer_identity_web.sql", import.meta.url),
    "utf8",
  );
  assert.match(migration, /values\s*\([\s\S]*?'client'\s*\)/i);
  assert.doesNotMatch(migration, /raw_user_meta_data\s*->>\s*'role'/i);
  assert.match(migration, /id\s*=\s*\(select auth\.uid\(\)\)/i);
  assert.match(migration, /grant update \(full_name\)/i);
  assert.match(migration, /grant insert \(id, full_name, role\)/i);
  assert.doesNotMatch(migration, /grant insert \([^)]*email/i);
  assert.match(migration, /foreign key \(id\) references auth\.users\(id\)[\s\S]*not valid/i);
});
