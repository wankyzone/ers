import assert from "node:assert/strict";
import test from "node:test";
import { isTrustedSameOriginRequest } from "../lib/request-origin.ts";

function request(origin, host, additionalHeaders = {}) {
  const headers = new Headers(additionalHeaders);
  if (origin !== undefined) headers.set("origin", origin);
  if (host !== undefined) headers.set("host", host);
  return new Request("https://internal.example/api/customer/profile", {
    headers,
  });
}

test("accepts the configured localhost development origin", () => {
  assert.equal(
    isTrustedSameOriginRequest(
      request("http://localhost:3000", "localhost:3000"),
      { NODE_ENV: "development", PORT: "3000" },
    ),
    true,
  );
});

test("accepts the exact Codespaces forwarded origin without trusting proxy headers", () => {
  const trustedHost =
    "curly-engine-p7pr79p5wpx72v9j-3000.app.github.dev";

  assert.equal(
    isTrustedSameOriginRequest(
      request(
        `https://${trustedHost}`,
        trustedHost,
        {
          "x-forwarded-host": "localhost:3000",
          "x-forwarded-proto": "http",
        },
      ),
      {
        NODE_ENV: "development",
        CODESPACES: "true",
        CODESPACE_NAME: "curly-engine-p7pr79p5wpx72v9j",
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev",
      },
    ),
    true,
  );
});

test("accepts the exact localhost origin received by the Codespaces development server", () => {
  assert.equal(
    isTrustedSameOriginRequest(
      request("http://localhost:3000", "localhost:3000"),
      {
        NODE_ENV: "development",
        CODESPACES: "true",
        CODESPACE_NAME: "curly-engine-p7pr79p5wpx72v9j",
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev",
      },
    ),
    true,
  );
});

test("accepts the canonical Codespaces origin when the proxy rewrites Host to its local listener", () => {
  const trustedHost =
    "curly-engine-p7pr79p5wpx72v9j-3000.app.github.dev";

  assert.equal(
    isTrustedSameOriginRequest(
      request(
        `https://${trustedHost}`,
        "localhost:3000",
        { "x-forwarded-host": trustedHost, "x-forwarded-proto": "https" },
      ),
      {
        NODE_ENV: "development",
        CODESPACES: "true",
        CODESPACE_NAME: "curly-engine-p7pr79p5wpx72v9j",
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev",
      },
    ),
    true,
  );
});

test("accepts only the configured production origin", () => {
  assert.equal(
    isTrustedSameOriginRequest(
      request(
        "https://ers.wankysoftware.com",
        "ers.wankysoftware.com",
      ),
      { NODE_ENV: "production", VERCEL_ENV: "production" },
    ),
    true,
  );
  assert.equal(
    isTrustedSameOriginRequest(
      request("http://localhost:3000", "localhost:3000"),
      { NODE_ENV: "production", VERCEL_ENV: "production" },
    ),
    false,
  );
});

test("rejects a mismatch between Origin and Host", () => {
  assert.equal(
    isTrustedSameOriginRequest(
      request(
        "https://curly-engine-p7pr79p5wpx72v9j-3000.app.github.dev",
        "attacker.example",
      ),
      {
        NODE_ENV: "development",
        CODESPACES: "true",
        CODESPACE_NAME: "curly-engine-p7pr79p5wpx72v9j",
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev",
      },
    ),
    false,
  );
});

test("rejects an untrusted external origin", () => {
  assert.equal(
    isTrustedSameOriginRequest(
      request(
        "https://attacker.example",
        "curly-engine-p7pr79p5wpx72v9j-3000.app.github.dev",
      ),
      {
        NODE_ENV: "development",
        CODESPACES: "true",
        CODESPACE_NAME: "curly-engine-p7pr79p5wpx72v9j",
        GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: "app.github.dev",
      },
    ),
    false,
  );
});

test("rejects missing and malformed origins", () => {
  const environment = { NODE_ENV: "development", PORT: "3000" };

  assert.equal(
    isTrustedSameOriginRequest(request(undefined, "localhost:3000"), environment),
    false,
  );
  assert.equal(
    isTrustedSameOriginRequest(request("https://[", "localhost:3000"), environment),
    false,
  );
  assert.equal(
    isTrustedSameOriginRequest(
      request("http://localhost:3000/path", "localhost:3000"),
      environment,
    ),
    false,
  );
});
