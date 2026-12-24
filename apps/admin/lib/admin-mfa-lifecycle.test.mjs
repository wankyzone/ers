import test from "node:test";
import assert from "node:assert/strict";

import {
  acquireMfaFlowScope,
  createEffectInstanceGuard,
} from "./admin-mfa-lifecycle.mjs";

test("Strict Mode effect replay shares one factor enrollment and one challenge", async () => {
  const first = acquireMfaFlowScope("admin-session");
  const second = acquireMfaFlowScope("admin-session");
  let enrollmentCount = 0;
  let challengeCount = 0;

  const [firstEnrollment, secondEnrollment] = await Promise.all([
    first.enrollOnce(async () => {
      enrollmentCount += 1;
      await Promise.resolve();
      return { factorId: "factor-1" };
    }),
    second.enrollOnce(async () => {
      enrollmentCount += 1;
      return { factorId: "factor-2" };
    }),
  ]);
  assert.equal(firstEnrollment.factorId, "factor-1");
  assert.equal(secondEnrollment.factorId, "factor-1");
  assert.equal(enrollmentCount, 1);

  const [firstChallenge, secondChallenge] = await Promise.all([
    first.challengeOnce("factor-1", async () => {
      challengeCount += 1;
      return "challenge-1";
    }),
    second.challengeOnce("factor-1", async () => {
      challengeCount += 1;
      return "challenge-2";
    }),
  ]);
  assert.equal(firstChallenge, "challenge-1");
  assert.equal(secondChallenge, "challenge-1");
  assert.equal(challengeCount, 1);

  first.release();
  second.release();
});

test("effect instance cancellation cannot be revived by a later Strict Mode mount", () => {
  const generation = { current: 0 };
  const first = createEffectInstanceGuard(generation);
  assert.equal(first.isCurrent(), true);
  first.cancel();

  const second = createEffectInstanceGuard(generation);
  assert.equal(second.isCurrent(), true);
  assert.equal(first.isCurrent(), false);
  first.cancel();
  assert.equal(second.isCurrent(), true);
  second.cancel();
});

test("Strict Mode replay reuses enrollment work after the first effect releases", async () => {
  const first = acquireMfaFlowScope("replay-session");
  let resolveEnrollment;
  let enrollmentCount = 0;
  const firstEnrollment = first.enrollOnce(
    () =>
      new Promise((resolve) => {
        enrollmentCount += 1;
        resolveEnrollment = resolve;
      }),
  );
  first.release();

  const second = acquireMfaFlowScope("replay-session");
  const secondEnrollment = second.enrollOnce(async () => {
    enrollmentCount += 1;
    return { factorId: "duplicate-factor" };
  });
  await Promise.resolve();
  resolveEnrollment({ factorId: "shared-factor" });

  assert.deepEqual(await firstEnrollment, { factorId: "shared-factor" });
  assert.deepEqual(await secondEnrollment, { factorId: "shared-factor" });
  assert.equal(enrollmentCount, 1);
  second.release();
});

test("failed enrollment and challenge operations can be retried", async () => {
  const scope = acquireMfaFlowScope("retry-session");
  let enrollmentCount = 0;
  await assert.rejects(
    scope.enrollOnce(async () => {
      enrollmentCount += 1;
      throw new Error("temporary failure");
    }),
    /temporary failure/,
  );
  const enrollment = await scope.enrollOnce(async () => {
    enrollmentCount += 1;
    return { factorId: "retry-factor" };
  });
  assert.equal(enrollment.factorId, "retry-factor");
  assert.equal(enrollmentCount, 2);

  let challengeCount = 0;
  await assert.rejects(
    scope.challengeOnce("retry-factor", async () => {
      challengeCount += 1;
      throw new Error("temporary challenge failure");
    }),
    /temporary challenge failure/,
  );
  const challenge = await scope.challengeOnce("retry-factor", async () => {
    challengeCount += 1;
    return "new-challenge";
  });
  assert.equal(challenge, "new-challenge");
  assert.equal(challengeCount, 2);
  scope.release();
});

test("failed challenge regeneration invalidates the previously issued challenge", async () => {
  const scope = acquireMfaFlowScope("regeneration-session");
  const first = await scope.challengeOnce("factor-1", async () => "old-challenge");
  assert.equal(first, "old-challenge");

  scope.invalidateChallenge("factor-1");
  await assert.rejects(
    scope.challengeOnce("factor-1", async () => {
      throw new Error("regeneration failed");
    }),
    /regeneration failed/,
  );
  await assert.rejects(
    scope.challengeOnce("factor-1", async () => {
      throw new Error("retry failed");
    }),
    /retry failed/,
  );
  scope.release();
});
