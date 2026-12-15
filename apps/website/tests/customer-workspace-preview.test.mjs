import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CUSTOMER_ERRANDS_FIXTURE,
  CUSTOMER_TRANSACTIONS_FIXTURE,
  RUNNER_APPLICATION_STATUS_EXAMPLES,
  WALLET_FUNDING_FEEDBACK_EXAMPLES,
  filterCustomerErrands,
  filterCustomerTransactions,
  getCustomerErrandActivitySummary,
  validateFundingPreviewAmount,
  validateRunnerApplicationDraft,
} from "../lib/customer-dashboard-data.ts";

test("errand fixtures support dashboard summaries and status filtering", () => {
  assert.deepEqual(getCustomerErrandActivitySummary(CUSTOMER_ERRANDS_FIXTURE), {
    total: 3,
    findingRunner: 1,
    inProgress: 1,
    completed: 1,
  });
  assert.deepEqual(
    filterCustomerErrands(CUSTOMER_ERRANDS_FIXTURE, "completed").map(
      ({ id }) => id,
    ),
    ["DEMO-1029"],
  );
  assert.equal(
    CUSTOMER_ERRANDS_FIXTURE.every((errand) => errand.timeline.length > 0),
    true,
  );
});

test("transaction filters combine type, status, and month", () => {
  const filtered = filterCustomerTransactions(CUSTOMER_TRANSACTIONS_FIXTURE, {
    type: "wallet_funding",
    status: "completed",
    month: "2026-12",
  });

  assert.deepEqual(
    filtered.map(({ id }) => id),
    ["DEMO-TX-2074"],
  );
  assert.deepEqual(
    filterCustomerTransactions(CUSTOMER_TRANSACTIONS_FIXTURE, {
      type: "all",
      status: "all",
      month: "2027-01",
    }),
    [],
  );
});

test("preview-only funding and runner application drafts validate required inputs", () => {
  assert.equal(validateFundingPreviewAmount("15000"), true);
  assert.equal(validateFundingPreviewAmount("12.5"), false);
  assert.equal(validateFundingPreviewAmount("0"), false);
  assert.equal(
    validateRunnerApplicationDraft({
      fullName: "  ",
      phone: "08012345678",
      serviceArea: "Ikeja",
    }),
    "Enter your full name.",
  );
  assert.equal(
    validateRunnerApplicationDraft({
      fullName: "Ada Example",
      phone: "08012345678",
      serviceArea: "Ikeja",
    }),
    null,
  );
  assert.deepEqual(
    RUNNER_APPLICATION_STATUS_EXAMPLES.map(({ status }) => status),
    ["pending", "approved", "rejected"],
  );
  assert.deepEqual(
    WALLET_FUNDING_FEEDBACK_EXAMPLES.map(({ status }) => status),
    ["pending", "completed", "failed"],
  );
});

test("new customer previews remain local and do not claim submissions", async () => {
  const [
    fundingPreview,
    runnerPreview,
    profilePage,
    workspaceSwitcher,
  ] = await Promise.all([
    readFile(
      new URL("../app/customer/wallet-funding-preview.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../app/customer/runner-application-preview.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../app/customer/profile/page.tsx", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../app/components/workspace-switcher.tsx", import.meta.url),
      "utf8",
    ),
  ]);

  assert.doesNotMatch(fundingPreview, /fetch\(/);
  assert.match(fundingPreview, /No payment was initialized/);
  assert.doesNotMatch(runnerPreview, /fetch\(/);
  assert.match(runnerPreview, /Nothing was saved or submitted/);
  assert.match(profilePage, /hasRunnerAccess=\{capabilities\.runner\}/);
  assert.match(runnerPreview, /href="\/become-a-runner"/);
  assert.match(workspaceSwitcher, /getAvailableWorkspacePaths\(capabilities\)/);
});
