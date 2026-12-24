import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getRunnerApplicationView,
  submitRunnerApplicationAndUpload,
  validateRunnerApplicationDraft,
} from "../lib/runner-application-state.ts";

const draft = {
  full_name: "Alex Runner",
  phone: "+234 801 234 5678",
  bvn: "12345678901",
  nin: "10987654321",
  account_number: "0123456789",
  account_name: "Alex Runner",
};

const application = (status, options = {}) => ({
  status,
  ...options,
  capabilities: { customer: true, runner: false },
});

test("validates NIN, BVN, and account number lengths and digits", () => {
  assert.equal(validateRunnerApplicationDraft(draft), null);
  assert.match(validateRunnerApplicationDraft({ ...draft, nin: "1234567890" }), /NIN/);
  assert.match(validateRunnerApplicationDraft({ ...draft, nin: "1234567890x" }), /NIN/);
  assert.match(validateRunnerApplicationDraft({ ...draft, bvn: "1234567890" }), /BVN/);
  assert.match(validateRunnerApplicationDraft({ ...draft, bvn: "1234567890x" }), /BVN/);
  assert.match(
    validateRunnerApplicationDraft({ ...draft, account_number: "123456789" }),
    /Account number/,
  );
  assert.match(
    validateRunnerApplicationDraft({ ...draft, account_number: "123456789a" }),
    /Account number/,
  );
});

test("application status separates new, pending recovery, rejection, and approval", () => {
  assert.equal(getRunnerApplicationView(application("not_applied")), "form");
  assert.equal(
    getRunnerApplicationView(application("pending", { has_documents: false })),
    "document-recovery",
  );
  assert.equal(
    getRunnerApplicationView(application("pending", { has_documents: true })),
    "pending-review",
  );
  assert.equal(getRunnerApplicationView(application("rejected")), "rejected");
  assert.equal(
    getRunnerApplicationView(application("approved")),
    "approved-awaiting-access",
  );
  assert.equal(
    getRunnerApplicationView({
      ...application("not_applied"),
      capabilities: { customer: true, runner: true },
    }),
    "approved",
  );
});

test("document upload failure leaves a submitted application recoverable without resubmitting", async () => {
  let submissions = 0;
  const workflow = await submitRunnerApplicationAndUpload(
    async () => { submissions += 1; },
    async () => { throw new Error("Temporary upload failure."); },
  );

  assert.equal(workflow.status, "documents_pending");
  assert.match(workflow.message, /Temporary upload failure/);
  assert.equal(submissions, 1);
});

test("the active form maps NIN to the legacy bank_code request field and keeps status upload retry", async () => {
  const source = await readFile(
    new URL(
      "../app/(runner-application)/runner/apply/runner-application-form.tsx",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(source, /bank_code:\s*draft\.nin\.trim\(\)/);
  assert.match(source, /uploadRunnerApplicationDocuments/);
  assert.match(source, /Retry document upload/);
  assert.match(source, /\/api\/runner-application\/status/);
});
