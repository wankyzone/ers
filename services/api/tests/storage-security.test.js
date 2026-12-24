import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import express from "express";

import { createStorageRouter } from "../routes/storage.js";
import { validateKycDocumentFiles } from "../services/kycDocumentValidation.js";

const JPEG_HEADER = Buffer.from([0xff, 0xd8, 0xff, 0x00]);

function createTestRouter(uploadDocuments, role = "runner") {
  const authenticateMiddleware = (req, res, next) => {
    if (req.headers.authorization !== "Bearer runner-session") {
      return res
        .status(401)
        .json({ success: false, message: "Authentication required." });
    }
    req.user = { id: `authenticated-${role}-id`, role };
    return next();
  };
  const authorizeMiddleware =
    (...roles) =>
    (req, res, next) => {
      if (!roles.includes(req.user?.role)) {
        return res.status(403).json({ success: false, message: "Forbidden." });
      }
      return next();
    };

  return createStorageRouter({
    authenticateMiddleware,
    authorizeMiddleware,
    uploadDocuments,
  });
}

async function listen(router) {
  const app = express();
  app.use(router);
  const server = createServer(app);
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  return { server, url: `http://127.0.0.1:${address.port}/upload` };
}

function closeServer(server) {
  return new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  });
}

test("KYC document validation enforces content type and size", () => {
  const valid = {
    nin: [
      { mimetype: "image/jpeg", size: JPEG_HEADER.length, buffer: JPEG_HEADER },
    ],
  };
  assert.deepEqual(validateKycDocumentFiles(valid), { success: true });

  assert.equal(
    validateKycDocumentFiles({
      selfie: [
        {
          mimetype: "image/png",
          size: JPEG_HEADER.length,
          buffer: JPEG_HEADER,
        },
      ],
    }).success,
    false,
  );
  assert.equal(
    validateKycDocumentFiles({
      nin: [
        {
          mimetype: "image/jpeg",
          size: 5 * 1024 * 1024 + 1,
          buffer: JPEG_HEADER,
        },
      ],
    }).success,
    false,
  );
});

test("unauthenticated uploads are rejected regardless of x-user-id", async (t) => {
  let uploaderCalled = false;
  const { server, url } = await listen(
    createTestRouter(async () => {
      uploaderCalled = true;
      return { success: true };
    }),
  );
  t.after(() => closeServer(server));

  const response = await fetch(url, {
    method: "POST",
    headers: { "x-user-id": "victim-user-id" },
  });
  assert.equal(response.status, 401);
  assert.equal(uploaderCalled, false);
});

test("upload ownership comes from the authenticated session, not x-user-id", async (t) => {
  let uploadedFor;
  const { server, url } = await listen(
    createTestRouter(async (userId) => {
      uploadedFor = userId;
      return { success: true, message: "uploaded" };
    }),
  );
  t.after(() => closeServer(server));

  const body = new FormData();
  body.append(
    "nin",
    new Blob([JPEG_HEADER], { type: "image/jpeg" }),
    "identity.jpg",
  );
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer runner-session",
      "x-user-id": "victim-user-id",
    },
    body,
  });

  assert.equal(response.status, 200);
  assert.equal(uploadedFor, "authenticated-runner-id");
});

test("customer and runner can both use the authenticated KYC upload route", async (t) => {
  for (const role of ["client", "runner"]) {
    let uploadedFor;
    const { server, url } = await listen(
      createTestRouter(async (userId) => {
        uploadedFor = userId;
        return { success: true };
      }, role),
    );
    t.after(() => closeServer(server));

    const body = new FormData();
    body.append(
      "nin",
      new Blob([JPEG_HEADER], { type: "image/jpeg" }),
      "identity.jpg",
    );
    const response = await fetch(url, {
      method: "POST",
      headers: { Authorization: "Bearer runner-session" },
      body,
    });

    assert.equal(response.status, 200);
    assert.equal(uploadedFor, `authenticated-${role}-id`);
  }
});

test("invalid document content is rejected before storage writes", async (t) => {
  let uploaderCalled = false;
  const { server, url } = await listen(
    createTestRouter(async () => {
      uploaderCalled = true;
      return { success: true };
    }),
  );
  t.after(() => closeServer(server));

  const body = new FormData();
  body.append(
    "nin",
    new Blob(["not actually a pdf"], { type: "application/pdf" }),
    "fake.pdf",
  );
  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer runner-session" },
    body,
  });

  assert.equal(response.status, 400);
  assert.equal(uploaderCalled, false);
});

test("successful document retry is accepted for the pending authenticated applicant", async (t) => {
  let uploadedFor;
  const { server, url } = await listen(
    createTestRouter(async (userId) => {
      uploadedFor = userId;
      return { success: true, message: "Documents uploaded successfully." };
    }),
  );
  t.after(() => closeServer(server));

  const body = new FormData();
  body.append(
    "nin",
    new Blob([JPEG_HEADER], { type: "image/jpeg" }),
    "identity.jpg",
  );
  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer runner-session",
    },
    body,
  });

  assert.equal(response.status, 200);
  assert.equal(uploadedFor, "authenticated-runner-id");
  assert.deepEqual(await response.json(), {
    success: true,
    message: "Documents uploaded successfully.",
  });
});

test("failed document upload can be retried without changing ownership", async (t) => {
  let attempt = 0;
  let uploadedFor;
  const { server, url } = await listen(
    createTestRouter(async (userId) => {
      attempt += 1;
      if (attempt === 1) {
        return {
          success: false,
          message: "Unable to upload document at this time.",
        };
      }
      uploadedFor = userId;
      return { success: true, message: "Documents uploaded successfully." };
    }),
  );
  t.after(() => closeServer(server));

  const body = new FormData();
  body.append(
    "selfie",
    new Blob([JPEG_HEADER], { type: "image/jpeg" }),
    "selfie.jpg",
  );

  const first = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer runner-session" },
    body,
  });
  assert.equal(first.status, 400);

  const second = await fetch(url, {
    method: "POST",
    headers: { Authorization: "Bearer runner-session" },
    body,
  });
  assert.equal(second.status, 200);
  assert.equal(uploadedFor, "authenticated-runner-id");
});

test("attempt to upload to another user's application does not alter target ownership", async (t) => {
  let uploadedFor;
  const { server, url } = await listen(
    createTestRouter(async (userId) => {
      uploadedFor = userId;
      return { success: true, message: "Documents uploaded successfully." };
    }),
  );
  t.after(() => closeServer(server));

  const body = new FormData();
  body.append(
    "nin",
    new Blob([JPEG_HEADER], { type: "image/jpeg" }),
    "identity.jpg",
  );
  body.append("application_id", "victim-application-id");

  const response = await fetch(url, {
    method: "POST",
    headers: {
      Authorization: "Bearer runner-session",
      "x-user-id": "victim-user-id",
    },
    body,
  });

  assert.equal(response.status, 200);
  assert.equal(uploadedFor, "authenticated-runner-id");
});
