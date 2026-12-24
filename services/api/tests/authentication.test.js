import test from "node:test";
import assert from "node:assert/strict";

process.env.SUPABASE_URL ??= "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-placeholder-key";

const { AUTH_ERROR_CODES, getApplicationUser, verifyAccessToken } =
  await import("../modules/protect/authService.js");
const { authenticate } = await import("../modules/protect/authenticate.js");

const confirmedAuthUser = {
  id: "user-1",
  email: "user@example.test",
  email_confirmed_at: "2026-12-01T10:00:00.000Z",
};

function createDb({ profile, runner, kyc }) {
  return {
    from(table) {
      return {
        select() {
          return this;
        },
        eq() {
          return this;
        },
        limit() {
          return this;
        },
        async single() {
          assert.equal(table, "profiles");
          return profile;
        },
        async maybeSingle() {
          return table === "runners" ? runner : kyc;
        },
      };
    },
  };
}

function createResponse() {
  return {
    statusCode: null,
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
}

async function authenticateRequest(
  authService,
  authorization = "Bearer test-token",
) {
  const req = { headers: { authorization } };
  const res = createResponse();
  let nextCalled = false;

  await authenticate(
    req,
    res,
    () => {
      nextCalled = true;
    },
    authService,
  );

  return { req, res, nextCalled };
}

test("confirmed Supabase user authenticates and preserves the trusted req.user shape", async () => {
  const authResult = await verifyAccessToken("test-token", {
    async getClaims() {
      return {
        data: { claims: { sub: confirmedAuthUser.id, aal: "aal1" } },
        error: null,
      };
    },
    async getUser(token) {
      assert.equal(token, "test-token");
      return { data: { user: confirmedAuthUser }, error: null };
    },
  });

  assert.deepEqual(authResult, {
    success: true,
    user: confirmedAuthUser,
    aal: "aal1",
  });

  const account = {
    id: confirmedAuthUser.id,
    email: confirmedAuthUser.email,
    role: "client",
    full_name: "Test User",
    kyc_verified: false,
    pin_set: true,
    risk_score: 0,
    verified: true,
    capabilities: { customer: true, runner: false },
  };
  const result = await authenticateRequest({
    async verifyAccessToken() {
      return authResult;
    },
    async getApplicationUser() {
      return { success: true, user: account };
    },
  });

  assert.equal(result.nextCalled, true);
  assert.deepEqual(result.req.user, {
    id: confirmedAuthUser.id,
    email: confirmedAuthUser.email,
    role: "client",
    fullName: "Test User",
    kycVerified: false,
    pinSet: true,
    riskScore: 0,
    verified: true,
    capabilities: { customer: true, runner: false },
    aal: "aal1",
  });
});

test("unconfirmed Supabase user is rejected before profile lookup", async () => {
  const authResult = await verifyAccessToken("test-token", {
    async getClaims() {
      return {
        data: { claims: { sub: confirmedAuthUser.id, aal: "aal1" } },
        error: null,
      };
    },
    async getUser() {
      return {
        data: { user: { ...confirmedAuthUser, email_confirmed_at: null } },
        error: null,
      };
    },
  });

  assert.deepEqual(authResult, {
    success: false,
    code: AUTH_ERROR_CODES.EMAIL_NOT_VERIFIED,
    message: "Email verification is required.",
  });

  let profileLookupCalled = false;
  const response = await authenticateRequest({
    async verifyAccessToken() {
      return authResult;
    },
    async getApplicationUser() {
      profileLookupCalled = true;
    },
  });

  assert.equal(response.nextCalled, false);
  assert.equal(profileLookupCalled, false);
  assert.equal(response.res.statusCode, 403);
  assert.deepEqual(response.res.body, {
    success: false,
    code: "EMAIL_NOT_VERIFIED",
    message: "Email verification is required.",
  });
});

test("invalid and expired Supabase tokens retain HTTP 401 behavior", async () => {
  const invalidTokenErrors = [
    { status: 400, code: "bad_jwt" },
    { status: 401, code: "token_expired" },
    { status: 400, name: "AuthSessionMissingError" },
    { status: 403, code: "user_not_found" },
  ];

  for (const error of invalidTokenErrors) {
    const result = await authenticateRequest({
      async verifyAccessToken(token) {
        return verifyAccessToken(token, {
          async getClaims() {
            return { data: null, error };
          },
          async getUser() {
            return {
              data: { user: null },
              error,
            };
          },
        });
      },
      async getApplicationUser() {
        assert.fail("Invalid tokens must not trigger profile lookup");
      },
    });

    assert.equal(result.res.statusCode, 401);
    assert.deepEqual(result.res.body, {
      success: false,
      code: "INVALID_ACCESS_TOKEN",
      message: "Invalid or expired access token.",
    });
  }
});

test("unexpected Supabase Auth API errors return controlled HTTP 503", async () => {
  for (const error of [
    { status: 400, code: "validation_failed" },
    { status: 403, code: "user_banned" },
    { status: 503, code: "unexpected_failure" },
  ]) {
    const result = await authenticateRequest({
      async verifyAccessToken(token) {
        return verifyAccessToken(token, {
          async getClaims() {
            return { data: null, error };
          },
          async getUser() {
            return { data: { user: null }, error };
          },
        });
      },
      async getApplicationUser() {
        assert.fail("Auth API failures must not trigger profile lookup");
      },
    });

    assert.equal(result.res.statusCode, 503);
    assert.deepEqual(result.res.body, {
      success: false,
      code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
      message: "Authentication service unavailable.",
    });
  }
});

test("missing and malformed authorization headers retain their 401 messages", async () => {
  for (const [authorization, message] of [
    [null, "Authorization header is required."],
    ["Basic test-token", "Authorization header must use the Bearer scheme."],
  ]) {
    const result = await authenticateRequest(
      {
        async verifyAccessToken() {
          assert.fail("Malformed authorization must not verify a token");
        },
        async getApplicationUser() {
          assert.fail("Malformed authorization must not resolve a profile");
        },
      },
      authorization,
    );

    assert.equal(result.res.statusCode, 401);
    assert.deepEqual(result.res.body, {
      success: false,
      code: "INVALID_ACCESS_TOKEN",
      message,
    });
  }
});

test("missing profile is distinguished from profile database failure", async (t) => {
  t.mock.method(console, "error", () => {});

  const missingProfile = await getApplicationUser(
    "user-1",
    createDb({
      profile: {
        data: null,
        error: { code: "PGRST116", details: "The result contains 0 rows" },
      },
    }),
  );
  const databaseFailure = await getApplicationUser(
    "user-1",
    createDb({
      profile: {
        data: null,
        error: { code: "08006", message: "private database detail" },
      },
    }),
  );

  assert.deepEqual(missingProfile, {
    success: false,
    code: AUTH_ERROR_CODES.APPLICATION_PROFILE_MISSING,
    message: "Application user not found.",
  });
  assert.deepEqual(databaseFailure, {
    success: false,
    code: AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
    message: "Authentication service unavailable.",
  });
});

test("missing profile returns 403 while database failures return controlled 503", async (t) => {
  t.mock.method(console, "error", () => {});

  const verifiedAuth = {
    async verifyAccessToken() {
      return { success: true, user: confirmedAuthUser };
    },
  };

  const missing = await authenticateRequest({
    ...verifiedAuth,
    async getApplicationUser() {
      return getApplicationUser(
        confirmedAuthUser.id,
        createDb({
          profile: {
            data: null,
            error: { code: "PGRST116", details: "The result contains 0 rows" },
          },
        }),
      );
    },
  });
  const unavailable = await authenticateRequest({
    ...verifiedAuth,
    async getApplicationUser() {
      return getApplicationUser(
        confirmedAuthUser.id,
        createDb({
          profile: {
            data: null,
            error: { code: "08006", message: "private database detail" },
          },
        }),
      );
    },
  });

  assert.equal(missing.res.statusCode, 403);
  assert.deepEqual(missing.res.body, {
    success: false,
    code: "APPLICATION_PROFILE_MISSING",
    message: "Application user not found.",
  });
  assert.equal(unavailable.res.statusCode, 503);
  assert.deepEqual(unavailable.res.body, {
    success: false,
    code: "AUTHENTICATION_SERVICE_UNAVAILABLE",
    message: "Authentication service unavailable.",
  });
  assert.doesNotMatch(
    JSON.stringify(unavailable.res.body),
    /private database detail/,
  );
});

test("missing runner record preserves customer capability but denies runner capability", async () => {
  const result = await getApplicationUser(
    "user-1",
    createDb({
      profile: {
        data: {
          id: "user-1",
          email: "user@example.test",
          role: "client",
          verified: true,
        },
        error: null,
      },
      runner: { data: null, error: null },
    }),
  );

  assert.equal(result.success, true);
  assert.deepEqual(result.user.capabilities, {
    customer: true,
    runner: false,
  });
});

test("missing approved KYC denies runner capability while retaining customer access", async () => {
  const result = await getApplicationUser(
    "user-1",
    createDb({
      profile: {
        data: {
          id: "user-1",
          email: "user@example.test",
          role: "runner",
          verified: true,
        },
        error: null,
      },
      runner: { data: { id: "user-1" }, error: null },
      kyc: { data: null, error: null },
    }),
  );

  assert.equal(result.success, true);
  assert.deepEqual(result.user.capabilities, {
    customer: true,
    runner: false,
  });
});

test("runner and KYC lookup errors fail closed as service unavailable", async (t) => {
  t.mock.method(console, "error", () => {});
  const profile = {
    data: {
      id: "user-1",
      email: "user@example.test",
      role: "runner",
      verified: true,
    },
    error: null,
  };

  const runnerFailure = await getApplicationUser(
    "user-1",
    createDb({
      profile,
      runner: {
        data: null,
        error: { code: "08006", message: "private runner detail" },
      },
    }),
  );
  const kycFailure = await getApplicationUser(
    "user-1",
    createDb({
      profile,
      runner: { data: { id: "user-1" }, error: null },
      kyc: {
        data: null,
        error: { code: "08006", message: "private KYC detail" },
      },
    }),
  );

  for (const result of [runnerFailure, kycFailure]) {
    assert.deepEqual(result, {
      success: false,
      code: AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
      message: "Authentication service unavailable.",
    });
  }
});

test("Supabase authentication infrastructure failures return controlled 503", async () => {
  const authResult = await verifyAccessToken("test-token", {
    async getClaims() {
      return { data: null, error: new Error("private Supabase detail") };
    },
    async getUser() {
      throw new Error("private Supabase detail");
    },
  });

  assert.deepEqual(authResult, {
    success: false,
    code: AUTH_ERROR_CODES.AUTHENTICATION_SERVICE_UNAVAILABLE,
    message: "Authentication service unavailable.",
  });

  const result = await authenticateRequest({
    async verifyAccessToken() {
      return authResult;
    },
    async getApplicationUser() {
      assert.fail("Auth service failure must not trigger profile lookup");
    },
  });

  assert.equal(result.res.statusCode, 503);
  assert.equal(
    JSON.stringify(result.res.body).includes("private Supabase detail"),
    false,
  );
});

test("OTP verification support requires authentication", async () => {
  const { readFile } = await import("node:fs/promises");
  const otpRoute = await readFile(
    new URL("../routes/otp.js", import.meta.url),
    "utf8",
  );

  assert.match(
    otpRoute,
    /router\.post\(['"]\/verify['"],\s*authenticate,\s*async/,
  );
});
