import test from "node:test";
import assert from "node:assert/strict";

import {
  commitAdminAuthRoute,
  createAdminVerificationGate,
} from "./admin-auth-verification.mjs";

test("concurrent events only verify a token once", async () => {
  const gate = createAdminVerificationGate();
  let releaseVerification;
  let verificationCount = 0;
  const verification = gate.run("session-token", async () => {
    verificationCount += 1;
    await new Promise((resolve) => {
      releaseVerification = resolve;
    });
    return true;
  });

  const duplicate = await gate.run("session-token", async () => {
    verificationCount += 1;
    return true;
  });
  assert.equal(duplicate, false);
  assert.equal(verificationCount, 1);

  releaseVerification();
  assert.equal(await verification, true);
  assert.equal(
    await gate.run("session-token", async () => {
      verificationCount += 1;
      return true;
    }),
    false,
  );
  assert.equal(verificationCount, 1);
});

test("a failed verification releases the token for a later retry", async () => {
  const gate = createAdminVerificationGate();

  await assert.rejects(
    gate.run("session-token", async () => {
      throw new Error("verification failed");
    }),
    /verification failed/,
  );

  let retryCount = 0;
  assert.equal(
    await gate.run("session-token", async () => {
      retryCount += 1;
      return true;
    }),
    true,
  );
  assert.equal(retryCount, 1);
});

test("reset invalidates in-flight verification without blocking a newer run", async () => {
  const gate = createAdminVerificationGate();
  let releaseOld;
  let releaseNew;
  const oldVerification = gate.run(
    "session-token",
    () =>
      new Promise((resolve) => {
        releaseOld = resolve;
      }),
  );
  await Promise.resolve();

  gate.reset();
  const newVerification = gate.run(
    "session-token",
    () =>
      new Promise((resolve) => {
        releaseNew = resolve;
      }),
  );
  await Promise.resolve();
  releaseOld(true);
  assert.equal(await oldVerification, false);

  assert.equal(
    await gate.run("session-token", async () => true),
    false,
    "the old operation must not erase the new in-flight entry",
  );

  releaseNew(true);
  assert.equal(await newVerification, true);
  assert.equal(await gate.run("session-token", async () => true), false);
});

test("MFA routes render by releasing loading before navigation", () => {
  const calls = [];
  const committed = commitAdminAuthRoute({
    route: "/mfa/enroll",
    isCurrent: () => true,
    setIsLoading: (loading) => calls.push(["loading", loading]),
    navigate: (route) => {
      calls.push(["navigate", route]);
      assert.deepEqual(calls[0], ["loading", false]);
    },
  });

  assert.equal(committed, true);
  assert.deepEqual(calls, [
    ["loading", false],
    ["navigate", "/mfa/enroll"],
  ]);
});

test("stale MFA routing does not release loading or navigate", () => {
  const calls = [];
  const committed = commitAdminAuthRoute({
    route: "/mfa/challenge",
    isCurrent: () => false,
    setIsLoading: (loading) => calls.push(["loading", loading]),
    navigate: (route) => calls.push(["navigate", route]),
  });

  assert.equal(committed, false);
  assert.deepEqual(calls, []);
});
