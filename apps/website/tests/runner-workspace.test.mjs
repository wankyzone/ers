import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  RUNNER_ACTIVE_ERRANDS_FIXTURE,
  RUNNER_AVAILABLE_ERRANDS_FIXTURE,
  RUNNER_COMPLETED_ERRANDS_FIXTURE,
  RUNNER_TRANSACTIONS_FIXTURE,
  RUNNER_VERIFICATION_STATUS_EXAMPLES,
  filterRunnerErrands,
  filterRunnerTransactions,
  formatNairaAmount,
  getRunnerActionPreviewMessage,
} from "../lib/runner-dashboard-data.ts";

test("runner errand fixtures separate board, active, and completed states", () => {
  assert.ok(RUNNER_AVAILABLE_ERRANDS_FIXTURE.length > 0);
  assert.ok(RUNNER_ACTIVE_ERRANDS_FIXTURE.length > 0);
  assert.ok(RUNNER_COMPLETED_ERRANDS_FIXTURE.length > 0);
  assert.ok(
    RUNNER_AVAILABLE_ERRANDS_FIXTURE.every(({ status }) => status === "created"),
  );
  assert.ok(
    RUNNER_ACTIVE_ERRANDS_FIXTURE.every(({ status }) => status === "accepted"),
  );
  assert.ok(
    RUNNER_COMPLETED_ERRANDS_FIXTURE.every(
      ({ status }) => status === "completed",
    ),
  );
});

test("available errand filters combine area and search terms", () => {
  const errands = filterRunnerErrands(
    RUNNER_AVAILABLE_ERRANDS_FIXTURE,
    "Lagos Island",
    "pharmacy",
  );
  assert.deepEqual(
    errands.map(({ id }) => id),
    ["DEMO-R-401"],
  );
  assert.deepEqual(
    filterRunnerErrands(RUNNER_AVAILABLE_ERRANDS_FIXTURE, "Ikeja", "Ikoyi"),
    [],
  );
});

test("runner transactions filter by type, status, and month", () => {
  const transactions = filterRunnerTransactions(RUNNER_TRANSACTIONS_FIXTURE, {
    type: "release",
    status: "completed",
    month: "2026-12",
  });
  assert.deepEqual(
    transactions.map(({ id }) => id),
    ["DEMO-R-TX-81"],
  );
  assert.equal(formatNairaAmount(5400), "₦5,400");
});

test("runner action previews state that no operation was performed", () => {
  for (const action of ["accept", "pickup", "complete"]) {
    assert.match(getRunnerActionPreviewMessage(action), /preview only/i);
    assert.match(getRunnerActionPreviewMessage(action), /no runner action was sent/i);
  }
  assert.deepEqual(
    RUNNER_VERIFICATION_STATUS_EXAMPLES.map(({ status }) => status),
    ["pending", "approved", "rejected"],
  );
});

test("runner workspace previews do not call operational APIs", async () => {
  const paths = [
    "../app/runner/errand-board.tsx",
    "../app/runner/active-errands.tsx",
    "../app/runner/transaction-history.tsx",
    "../app/runner/verification-status.tsx",
    "../app/runner/profile-settings.tsx",
    "../app/runner/earnings/page.tsx",
  ];
  const sources = await Promise.all(
    paths.map((path) => readFile(new URL(path, import.meta.url), "utf8")),
  );

  for (const source of sources) {
    assert.doesNotMatch(source, /\bfetch\s*\(/);
    assert.doesNotMatch(source, /\b(acceptErrand|completeErrand|withdraw|transfer)\s*\(/i);
  }

  const [layout, profile] = await Promise.all([
    readFile(new URL("../app/runner/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/runner/profile/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(layout, /WorkspaceSwitcher/);
  assert.match(layout, /capabilities/);
  assert.match(profile, /requireWorkspaceUser\(supabase, "runner"\)/);
});
