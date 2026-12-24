import assert from "node:assert/strict";
import test from "node:test";
import { uploadRunnerApplicationDocuments } from "../lib/runner-application-upload.ts";

test("uploads selected documents to the existing private-storage API with the user token", async () => {
  const file = new File(["%PDF-1.7"], "identity.pdf", {
    type: "application/pdf",
  });
  let upstream;
  await uploadRunnerApplicationDocuments(
    { nin: file },
    {
      apiOrigin: "https://api.ers.example",
      getAccessToken: async () => "customer-access-token",
      fetcher: async (url, init) => {
        upstream = {
          url: String(url),
          headers: init.headers,
          form: init.body,
        };
        return Response.json({ success: true });
      },
    },
  );

  assert.equal(upstream.url, "https://api.ers.example/api/storage/upload");
  assert.equal(
    upstream.headers.Authorization,
    "Bearer customer-access-token",
  );
  assert.equal(upstream.form.get("nin").name, "identity.pdf");
  assert.equal(upstream.form.has("user_id"), false);
});

test("does not call storage without a configured API or authenticated user token", async () => {
  const file = new File(["%PDF-1.7"], "identity.pdf", {
    type: "application/pdf",
  });
  let called = false;
  const dependencies = {
    apiOrigin: "https://api.ers.example",
    getAccessToken: async () => null,
    fetcher: async () => {
      called = true;
      return Response.json({ success: true });
    },
  };

  await assert.rejects(
    () => uploadRunnerApplicationDocuments({ nin: file }, dependencies),
    /session expired/i,
  );
  assert.equal(called, false);
  await assert.rejects(
    () =>
      uploadRunnerApplicationDocuments(
        { nin: file },
        { ...dependencies, apiOrigin: null, getAccessToken: async () => "token" },
      ),
    /not configured/i,
  );
  assert.equal(called, false);
});
