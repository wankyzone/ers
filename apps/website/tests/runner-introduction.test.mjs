import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  getRunnerIntroductionApplicationHref,
  RUNNER_APPLICATION_LOGIN_PATH,
} from "../lib/runner-introduction.ts";

function access(
  capabilities,
  user = { id: "account-user" },
  status = "authenticated",
) {
  return {
    user,
    profile: user ? { id: user.id, role: "client" } : null,
    capabilities,
    status,
    code: null,
  };
}

test("Runner introduction routes by confirmed capability without granting Runner fallback", () => {
  assert.equal(
    getRunnerIntroductionApplicationHref(
      access(
        { customer: true, runner: false },
        { id: "account-user" },
        "capability_unavailable",
      ),
    ),
    "/runner/apply",
  );
  assert.equal(
    getRunnerIntroductionApplicationHref(
      access({ customer: true, runner: true }),
    ),
    "/runner",
  );
  assert.equal(
    getRunnerIntroductionApplicationHref(
      access({ customer: true, runner: false }),
    ),
    "/runner/apply",
  );
  assert.equal(
    getRunnerIntroductionApplicationHref(
      access({ customer: false, runner: false }, null),
    ),
    RUNNER_APPLICATION_LOGIN_PATH,
  );
});

test("public Runner introduction and authenticated application use the existing workflow", async () => {
  const [page, applicationPage, applicationForm, oldRoute, authForm, verificationForm] =
    await Promise.all([
      readFile(
        new URL("../app/become-a-runner/page.tsx", import.meta.url),
        "utf8",
      ),
      readFile(
        new URL(
          "../app/(runner-application)/runner/apply/page.tsx",
          import.meta.url,
        ),
        "utf8",
      ),
      readFile(
        new URL(
          "../app/(runner-application)/runner/apply/runner-application-form.tsx",
          import.meta.url,
        ),
        "utf8",
      ),
      readFile(
        new URL("../app/for-runners/page.tsx", import.meta.url),
        "utf8",
      ),
      readFile(
        new URL("../app/auth/customer-auth-form.tsx", import.meta.url),
        "utf8",
      ),
      readFile(
        new URL(
          "../app/auth/email-verification-form.tsx",
          import.meta.url,
        ),
        "utf8",
      ),
    ]);

  assert.match(page, /getApplicationHref/);
  assert.match(page, /export const dynamic = "force-dynamic"/);
  assert.match(page, /catch \{/);
  assert.match(page, /getSignedInAccountAccess/);
  assert.match(page, /Runner receives[\s\S]*80%/);
  assert.match(page, /ERS retains[\s\S]*20%/);
  assert.match(page, /₦10,000[\s\S]*₦8,000[\s\S]*₦2,000/);
  assert.match(page, /This is an example only, not a guaranteed earning/);
  assert.match(page, /<details/);

  assert.match(applicationPage, /requireWorkspaceUser\(supabase, "customer"\)/);
  assert.match(applicationPage, /access\.capabilities\.runner/);
  assert.match(applicationPage, /redirect\("\/runner"\)/);
  assert.match(applicationForm, /Personal information/);
  assert.match(applicationForm, /Identity verification/);
  assert.match(applicationForm, /Bank and account details/);
  assert.match(applicationForm, /Supporting documents/);
  assert.match(applicationForm, /Review and submit/);
  assert.match(applicationForm, /bank_code:\s*draft\.nin\.trim\(\)/);

  assert.match(oldRoute, /redirect\("\/become-a-runner"\)/);
  assert.match(authForm, /getWorkspaceRedirectPath/);
  assert.match(authForm, /nextPath/);
  assert.match(verificationForm, /next=\$\{encodeURIComponent\(requestedPath\)\}/);
});
