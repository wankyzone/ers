import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import {
  CUSTOMER_DASHBOARD_SAMPLE_NOTICE,
  CUSTOMER_WORKSPACE_NAVIGATION,
  CUSTOMER_WALLET_SUMMARY_FIXTURE,
  RECENT_CUSTOMER_ERRANDS_FIXTURE,
  formatNairaAmount,
} from "../lib/customer-dashboard-data.ts";

test("customer navigation maps each workspace section to a dedicated route", async () => {
  assert.deepEqual(
    CUSTOMER_WORKSPACE_NAVIGATION,
    [
      { label: "Overview", href: "/customer" },
      { label: "My Errands", href: "/customer/errands" },
      { label: "Wallet", href: "/customer/wallet" },
      { label: "Transactions", href: "/customer/transactions" },
      { label: "Profile and Settings", href: "/customer/profile" },
    ],
  );

  const [navigation, routePages] = await Promise.all([
    readFile(new URL("../app/customer/section-navigation.tsx", import.meta.url), "utf8"),
    Promise.all([
      "../app/customer/page.tsx",
      "../app/customer/errands/page.tsx",
      "../app/customer/wallet/page.tsx",
      "../app/customer/transactions/page.tsx",
      "../app/customer/profile/page.tsx",
    ].map((path) => readFile(new URL(path, import.meta.url), "utf8"))),
  ]);
  assert.match(navigation, /from "next\/link"/);
  assert.match(navigation, /usePathname/);
  assert.match(navigation, /href=\{href\}/);
  assert.match(navigation, /aria-current=\{isActive \? "page" : undefined\}/);
  assert.doesNotMatch(navigation, /href="#/);
  assert.ok(routePages.every((page) => page.includes("<main")));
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
  const [errandsPage, profilePage, errandForm, profileForm] = await Promise.all([
    readFile(new URL("../app/customer/errands/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/customer/profile/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/customer/errand-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/customer/profile-form.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(errandsPage, /<ErrandForm\s*\/>/);
  assert.match(profilePage, /<ProfileForm initialName=/);
  assert.match(errandForm, /fetch\("\/api\/errands"/);
  assert.match(profileForm, /fetch\("\/api\/customer\/profile"/);
});
