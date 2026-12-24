import assert from "node:assert/strict";
import test from "node:test";
import { NextRequest, NextResponse } from "next/server.js";
import { copyResponseCookies } from "../lib/response-cookies.ts";
import { proxy } from "../proxy.ts";

const user = {
  id: "cookie-test-user",
  email: "cookie-test@example.com",
  email_confirmed_at: "2026-01-01T00:00:00Z",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: {},
  aud: "authenticated",
  created_at: new Date().toISOString(),
};

function createExpiredSessionCookie() {
  const session = {
    access_token: "expired-access-token",
    refresh_token: "valid-refresh-token",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) - 60,
    user,
  };
  return `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
}

async function runProxyWithRefresh(
  t,
  pathname,
  { authFailure = false, authServiceFailure = false } = {},
) {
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

  const fetchCalls = [];
  t.mock.method(globalThis, "fetch", async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    fetchCalls.push(url.pathname);
    if (url.pathname === "/auth/v1/token") {
      return Response.json({
        access_token: "refreshed-access-token",
        token_type: "bearer",
        expires_in: 3600,
        refresh_token: "refreshed-refresh-token",
        user,
      });
    }
    if (url.pathname === "/auth/v1/user") {
      if (authFailure) {
        return Response.json({ message: "Invalid token" }, { status: 401 });
      }
      if (authServiceFailure) {
        return Response.json({ message: "Authentication unavailable" }, { status: 503 });
      }
      return Response.json(user);
    }
    assert.fail(`Unexpected auth request: ${url.pathname}`);
  });

  const request = new NextRequest(`https://ers.example${pathname}`);
  request.cookies.set("sb-unit-test-auth-token", createExpiredSessionCookie());
  const response = await proxy(request);
  t.mock.restoreAll();

  assert.ok(fetchCalls.includes("/auth/v1/token"), "session refresh was exercised");
  const refreshCookie = response.cookies.getAll().find((cookie) =>
    cookie.name.startsWith("sb-unit-test-auth-token"),
  );
  assert.ok(refreshCookie, "refreshed Supabase cookie should be present");
  return { response, refreshCookie, fetchCalls };
}

test("unauthenticated redirect to login preserves session-refresh cookies", async (t) => {
  const { response } = await runProxyWithRefresh(t, "/customer", {
    authFailure: true,
  });
  assert.equal(response.status, 307);
  assert.equal(new URL(response.headers.get("location")).pathname, "/login");
  assert.ok(
    response.cookies.getAll().some((cookie) =>
      cookie.name.startsWith("sb-unit-test-auth-token"),
    ),
  );
});

test("verified workspace requests refresh sessions and defer capabilities to layouts", async (t) => {
  const { response, fetchCalls } = await runProxyWithRefresh(t, "/runner");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-middleware-next"), "1");
  assert.ok(fetchCalls.includes("/auth/v1/token"));
  assert.ok(fetchCalls.includes("/auth/v1/user"));
  assert.ok(fetchCalls.every((path) => path.startsWith("/auth/v1/")));
  assert.ok(
    response.cookies.getAll().some((cookie) =>
      cookie.name.startsWith("sb-unit-test-auth-token"),
    ),
  );
});

test("authentication service failure returns a controlled 503 with refreshed cookies", async (t) => {
  t.mock.method(console, "error", () => {});
  const { response } = await runProxyWithRefresh(t, "/customer", {
    authServiceFailure: true,
  });
  assert.equal(response.status, 503);
  assert.ok(
    response.cookies.getAll().some((cookie) =>
      cookie.name.startsWith("sb-unit-test-auth-token"),
    ),
  );
});

test("cookie copying preserves security, expiry, and scope options", () => {
  const source = NextResponse.next();
  const destination = NextResponse.redirect("https://ers.example/login");
  const expires = new Date("2030-01-02T03:04:05.000Z");
  source.cookies.set("session", "refreshed", {
    path: "/customer",
    maxAge: 7200,
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    domain: "ers.example",
  });
  source.cookies.set("persistent", "value", {
    path: "/runner",
    expires,
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    domain: "ers.example",
  });

  copyResponseCookies(source, destination);

  const sessionCookie = destination.cookies.get("session");
  assert.equal(sessionCookie?.value, "refreshed");
  assert.equal(sessionCookie?.path, "/customer");
  assert.equal(sessionCookie?.maxAge, 7200);
  assert.equal(sessionCookie?.httpOnly, true);
  assert.equal(sessionCookie?.secure, true);
  assert.equal(sessionCookie?.sameSite, "strict");
  assert.equal(sessionCookie?.domain, "ers.example");

  const persistentCookie = destination.cookies.get("persistent");
  assert.equal(persistentCookie?.value, "value");
  assert.equal(persistentCookie?.path, "/runner");
  assert.equal(persistentCookie?.expires?.toISOString(), expires.toISOString());
  assert.equal(persistentCookie?.httpOnly, true);
  assert.equal(persistentCookie?.secure, true);
  assert.equal(persistentCookie?.sameSite, "strict");
  assert.equal(persistentCookie?.domain, "ers.example");
});
