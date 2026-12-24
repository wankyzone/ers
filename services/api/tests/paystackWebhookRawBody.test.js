import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test from "node:test";

process.env.SUPABASE_URL ??= "http://127.0.0.1:54321";
process.env.SUPABASE_SERVICE_ROLE_KEY ??= "test-placeholder-key";
process.env.PAYSTACK_SECRET_KEY = "raw-body-test-secret";

const { createApiServer } =
  await import("../app.js");

async function withServer(run) {
  const { server } = createApiServer();
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  }
}

async function postWebhook(baseUrl, alias, body, signature) {
  const headers = { "Content-Type": "application/json" };
  if (signature !== null) {
    headers["x-paystack-signature"] = signature;
  }
  const response = await fetch(`${baseUrl}${alias}`, {
    method: "POST",
    headers,
    body,
  });
  return { status: response.status, body: await response.json() };
}

test("both Paystack webhook aliases accept a valid signature over the exact raw body", async () => {
  await withServer(async (baseUrl) => {
    const body = JSON.stringify({
      event: "balance.available",
      data: { balance: 12345 },
    });
    const signature = crypto
      .createHmac("sha512", "raw-body-test-secret")
      .update(body)
      .digest("hex");

    for (const alias of ["/paystack/webhook", "/api/paystack/webhook"]) {
      const result = await postWebhook(baseUrl, alias, body, signature);
      assert.equal(result.status, 200);
      assert.equal(result.body.success, true);
    }
  });
});

test("invalid signatures and modified bodies are rejected on both aliases", async () => {
  await withServer(async (baseUrl) => {
    const original = JSON.stringify({
      event: "balance.available",
      data: { balance: 12345 },
    });
    const validSignature = crypto
      .createHmac("sha512", "raw-body-test-secret")
      .update(original)
      .digest("hex");

    for (const alias of ["/paystack/webhook", "/api/paystack/webhook"]) {
      const invalid = await postWebhook(
        baseUrl,
        alias,
        original,
        "invalid-signature",
      );
      assert.equal(invalid.status, 401);

      const modified = original.replace("12345", "12346");
      const modifiedBody = await postWebhook(
        baseUrl,
        alias,
        modified,
        validSignature,
      );
      assert.equal(modifiedBody.status, 401);
    }
  });
});

test("missing signatures are rejected on both Paystack webhook aliases", async () => {
  await withServer(async (baseUrl) => {
    const body = JSON.stringify({
      event: "balance.available",
      data: { balance: 12345 },
    });

    for (const alias of ["/paystack/webhook", "/api/paystack/webhook"]) {
      const result = await postWebhook(baseUrl, alias, body, null);
      assert.equal(result.status, 401);
    }
  });
});
