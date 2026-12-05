import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CUSTOMER_DASHBOARD_SAMPLE_NOTICE,
  CUSTOMER_WORKSPACE_NAVIGATION,
  CUSTOMER_WALLET_SUMMARY_FIXTURE,
  RECENT_CUSTOMER_ERRANDS_FIXTURE,
  formatNairaAmount,
  getCustomerNavigationHref,
} from "../lib/customer-dashboard-data.ts";

test("customer navigation covers the dashboard sections with unique anchors", async () => {
  assert.deepEqual(
    CUSTOMER_WORKSPACE_NAVIGATION.map(({ label }) => label),
    ["Overview", "My Errands", "Wallet", "Transactions", "Profile and Settings"],
  );

  const hrefs = CUSTOMER_WORKSPACE_NAVIGATION.map(({ href }) => href);
  assert.equal(new Set(hrefs).size, hrefs.length);
  assert.ok(hrefs.every((href) => /^#[a-z-]+$/.test(href)));
  assert.equal(getCustomerNavigationHref("#profile"), "#profile");
  assert.equal(getCustomerNavigationHref("#not-a-section"), null);

  const [page, navigation, componentIds] = await Promise.all([
    readFile(new URL("../app/customer/page.tsx", import.meta.url), "utf8"),
    readFile(
      new URL("../app/customer/section-navigation.tsx", import.meta.url),
      "utf8",
    ),
    Promise.all([
      readFile(new URL("../app/customer/wallet-summary.tsx", import.meta.url), "utf8"),
      readFile(new URL("../app/customer/recent-errands.tsx", import.meta.url), "utf8"),
    ]),
  ]);
  const sectionMarkup = `${page}\n${componentIds.join("\n")}`;
  assert.match(page, /<CustomerSectionNavigation\s*\/>/);
  assert.match(navigation, /href=\{href\}/);
  assert.match(navigation, /aria-current=\{isActive \? "location" : undefined\}/);
  assert.match(navigation, /history\.replaceState/);
  assert.match(navigation, /scrollIntoView/);
  for (const href of hrefs) {
    assert.ok(sectionMarkup.includes(`id="${href.slice(1)}"`), `${href} has a target`);
  }
});

test("dashboard fixtures are clearly marked as sample data and have typed statuses", () => {
  assert.match(CUSTOMER_DASHBOARD_SAMPLE_NOTICE, /sample data only/i);
  assert.ok(
    Object.values(CUSTOMER_WALLET_SUMMARY_FIXTURE).every(
      (amount) => Number.isSafeInteger(amount) && amount >= 0,
    ),
  );
  assert.ok(RECENT_CUSTOMER_ERRANDS_FIXTURE.length > 0);
  assert.equal(
    new Set(RECENT_CUSTOMER_ERRANDS_FIXTURE.map(({ id }) => id)).size,
    RECENT_CUSTOMER_ERRANDS_FIXTURE.length,
  );
  assert.ok(
    RECENT_CUSTOMER_ERRANDS_FIXTURE.every((errand) =>
      ["finding_runner", "in_progress", "completed"].includes(errand.status),
    ),
  );
  assert.equal(formatNairaAmount(28500), "₦28,500");
});

test("customer dashboard retains existing errand and profile forms", async () => {
  const [page, errandForm, profileForm] = await Promise.all([
    readFile(new URL("../app/customer/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/customer/errand-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/customer/profile-form.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(page, /<ErrandForm\s*\/>/);
  assert.match(page, /<ProfileForm initialName=/);
  assert.match(errandForm, /fetch\("\/api\/errands"/);
  assert.match(profileForm, /fetch\("\/api\/customer\/profile"/);
});
