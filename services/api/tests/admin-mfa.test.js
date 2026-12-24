import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createServer } from "node:http";
import { createClient } from "@supabase/supabase-js";
import { exportJWK, generateKeyPair, SignJWT } from "jose";

process.env.SUPABASE_URL ??= "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-placeholder-key";

const { verifyAccessToken, AUTH_ERROR_CODES } =
  await import("../modules/protect/authService.js");
const { requireAdminAal2 } = await import("../modules/protect/authorize.js");
const { authorizeAdmin } = await import("../modules/protect/authorize.js");
const { authenticate } = await import("../modules/protect/authenticate.js");
const { authorize } = await import("../modules/protect/authorize.js");

const testSupabaseUrl = "http://127.0.0.1:54321";
const { publicKey: testPublicKey, privateKey: testPrivateKey } =
  await generateKeyPair("RS256");
const testJwk = await exportJWK(testPublicKey);
testJwk.kid = "ers-admin-mfa-test-key";
testJwk.alg = "RS256";
testJwk.use = "sig";
const testAuthClient = createClient(testSupabaseUrl, "test-anon-key");
const signedUsers = new Map();

async function createSignedToken(role, aal) {
  const id = `${role}-user`;
  const token = await new SignJWT({ aal })
    .setProtectedHeader({ alg: "RS256", kid: testJwk.kid })
    .setSubject(id)
    .setIssuer(`${testSupabaseUrl}/auth/v1`)
    .setAudience("authenticated")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(testPrivateKey);
  signedUsers.set(token, { id, role });
  return token;
}

const verifiedTestAuth = {
  getClaims: (token) =>
    testAuthClient.auth.getClaims(token, { jwks: { keys: [testJwk] } }),
  async getUser(token) {
    const user = signedUsers.get(token);
    return {
      data: {
        user: user
          ? {
              id: user.id,
              email: `${user.role}@example.test`,
              email_confirmed_at: "2026-12-01T10:00:00.000Z",
            }
          : null,
      },
      error: user ? null : { code: "bad_jwt" },
    };
  },
};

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

async function runAalMiddleware(req, envValue) {
  const previous = process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
  if (envValue === undefined) {
    delete process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
  } else {
    process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED = envValue;
  }

  try {
    const res = createResponse();
    let nextCalled = false;
    await requireAdminAal2()(req, res, () => {
      nextCalled = true;
    });
    return { res, nextCalled };
  } finally {
    if (previous === undefined) {
      delete process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
    } else {
      process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED = previous;
    }
  }
}

async function requestThroughAuthChain({
  role,
  aal,
  enforcementEnabled,
  route,
}) {
  const previous = process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
  if (enforcementEnabled) {
    process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED = "true";
  } else {
    delete process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
  }

  let server;
  try {
    const token = await createSignedToken(role, aal);
    const authService = {
      verifyAccessToken: (accessToken) =>
        verifyAccessToken(accessToken, verifiedTestAuth),
      async getApplicationUser(userId) {
        const user = [...signedUsers.values()].find(
          (candidate) => candidate.id === userId,
        );
        return {
          success: true,
          user: {
            id: userId,
            role: user?.role,
            capabilities: {
              customer: user?.role === "client" || user?.role === "runner",
              runner: user?.role === "runner",
            },
          },
        };
      },
    };
    const authentication = (req, res, next) =>
      authenticate(req, res, next, authService);
    const app = express();

    if (route === "admin") {
      app.get(
        "/privileged",
        authentication,
        authorizeAdmin(),
        requireAdminAal2(),
        (_req, res) => res.status(200).json({ success: true }),
      );
    } else {
      app.get(
        "/applicant",
        authentication,
        authorize("client", "runner"),
        (_req, res) => res.status(200).json({ success: true }),
      );
    }

    server = createServer(app);
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");

    const response = await fetch(
      `http://127.0.0.1:${address.port}/${route === "admin" ? "privileged" : "applicant"}`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    );
    return { status: response.status, body: await response.json() };
  } finally {
    if (server) {
      await new Promise((resolve) => {
        server.close(resolve);
        server.closeAllConnections();
      });
    }
    if (previous === undefined) {
      delete process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED;
    } else {
      process.env.ERS_ADMIN_MFA_ENFORCEMENT_ENABLED = previous;
    }
  }
}

test("cryptographically verified AAL1 and AAL2 claims are identified", async () => {
  for (const aal of ["aal1", "aal2"]) {
    const token = await createSignedToken("user", aal);
    const result = await verifyAccessToken(token, verifiedTestAuth);
    assert.equal(result.success, true);
    assert.equal(result.aal, aal);
  }
});

test("missing AAL and invalid claims are handled fail closed", async () => {
  const missing = await verifyAccessToken("test-token", {
    async getClaims() {
      return {
        data: { claims: { sub: "user-1" } },
        error: null,
      };
    },
    async getUser() {
      return {
        data: {
          user: {
            id: "user-1",
            email_confirmed_at: "2026-12-01T10:00:00.000Z",
          },
        },
        error: null,
      };
    },
  });
  assert.equal(missing.success, true);
  assert.equal(missing.aal, null);

  const invalid = await verifyAccessToken("test-token", {
    async getClaims() {
      return {
        data: null,
        error: { code: "bad_jwt", message: "invalid" },
      };
    },
  });
  assert.deepEqual(invalid, {
    success: false,
    code: AUTH_ERROR_CODES.INVALID_ACCESS_TOKEN,
    message: "Invalid or expired access token.",
  });
});

test("token subject mismatch is rejected", async () => {
  const result = await verifyAccessToken("test-token", {
    async getClaims() {
      return {
        data: { claims: { sub: "different-user", aal: "aal2" } },
        error: null,
      };
    },
    async getUser() {
      return {
        data: {
          user: {
            id: "user-1",
            email_confirmed_at: "2026-12-01T10:00:00.000Z",
          },
        },
        error: null,
      };
    },
  });
  assert.equal(result.success, false);
  assert.equal(result.code, "INVALID_ACCESS_TOKEN");
});

test(
  "feature flag disabled preserves administrator access",
  { concurrency: false },
  async () => {
    const result = await runAalMiddleware(
      { user: { role: "admin", aal: "aal1" } },
      undefined,
    );
    assert.equal(result.nextCalled, true);
  },
);

test(
  "feature flag enabled denies AAL1 administrator with MFA_REQUIRED",
  { concurrency: false },
  async () => {
    const result = await runAalMiddleware(
      { user: { role: "admin", aal: "aal1" } },
      "true",
    );
    assert.equal(result.nextCalled, false);
    assert.equal(result.res.statusCode, 403);
    assert.equal(result.res.body.code, "MFA_REQUIRED");
  },
);

test(
  "feature flag enabled allows AAL2 administrator",
  { concurrency: false },
  async () => {
    const result = await runAalMiddleware(
      { user: { role: "admin", aal: "aal2" } },
      "true",
    );
    assert.equal(result.nextCalled, true);
  },
);

test(
  "admin HTTP middleware chain rejects AAL1 and accepts AAL2 when enforcement is enabled",
  { concurrency: false },
  async () => {
    const aal1 = await requestThroughAuthChain({
      role: "admin",
      aal: "aal1",
      enforcementEnabled: true,
      route: "admin",
    });
    assert.equal(aal1.status, 403);
    assert.equal(aal1.body.code, "MFA_REQUIRED");

    const aal2 = await requestThroughAuthChain({
      role: "admin",
      aal: "aal2",
      enforcementEnabled: true,
      route: "admin",
    });
    assert.equal(aal2.status, 200);
  },
);

test(
  "admin HTTP middleware chain allows AAL1 when enforcement is disabled",
  { concurrency: false },
  async () => {
    const result = await requestThroughAuthChain({
      role: "admin",
      aal: "aal1",
      enforcementEnabled: false,
      route: "admin",
    });
    assert.equal(result.status, 200);
  },
);

test(
  "customer and runner authenticated routes continue to allow AAL1",
  { concurrency: false },
  async () => {
    for (const role of ["client", "runner"]) {
      const result = await requestThroughAuthChain({
        role,
        aal: "aal1",
        enforcementEnabled: true,
        route: "applicant",
      });
      assert.equal(result.status, 200);
    }
  },
);

test("non-administrator cannot access administrator endpoints even with AAL2", () => {
  const res = createResponse();
  let nextCalled = false;
  authorizeAdmin()({ user: { role: "client", aal: "aal2" } }, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

test("customer and runner AAL1 access remains outside global MFA enforcement", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../app.js", import.meta.url), "utf8");
  assert.match(source, /app\.use\(['"]\/errands['"], errandsRouter\)/);
  assert.match(source, /app\.use\(['"]\/kyc['"], kycRouter\)/);
  assert.doesNotMatch(source, /app\.use\(authenticate,\s*requireAdminAal2/);
});

test("bootstrap /admin/me remains authentication and role protected without AAL2 middleware", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(
    new URL("../routes/admin.js", import.meta.url),
    "utf8",
  );
  assert.match(
    source,
    /router\.get\(['"]\/me['"],\s*authenticate,\s*authorizeAdmin\(\)/,
  );
  assert.doesNotMatch(source, /requireAdminAal2/);
  assert.match(source, /Bootstrap exception/);
});
