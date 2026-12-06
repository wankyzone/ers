import { createClient } from "@supabase/supabase-js";
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from "@playwright/test";
import { randomBytes } from "node:crypto";

const supabaseUrl = process.env.E2E_LOCAL_SUPABASE_URL;
const serviceRoleKey = process.env.E2E_LOCAL_SUPABASE_SERVICE_ROLE_KEY;
const inbucketUrl = process.env.E2E_INBUCKET_URL;
const appUrl = "http://localhost:3000";

if (!supabaseUrl || !serviceRoleKey || !inbucketUrl) {
  throw new Error("The isolated local E2E environment is required.");
}

const configuredHost = new URL(supabaseUrl).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(configuredHost)) {
  throw new Error("Test account creation is restricted to local Supabase.");
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
  },
});

type TestAccount = {
  email: string;
  password: string;
  userId?: string;
};

function makeAccount(): TestAccount {
  const suffix = randomBytes(10).toString("hex");
  return {
    email: `ers-e2e-${suffix}@example.test`,
    password: `E2e-${randomBytes(24).toString("base64url")}!`,
  };
}

function requireNoError(error: { message: string } | null) {
  if (error) throw new Error("Local E2E fixture setup failed.");
}

async function findAccountId(account: TestAccount) {
  const { data, error } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  requireNoError(error);
  const user = data.users.find(
    (candidate) => candidate.email === account.email,
  );
  if (!user) throw new Error("Local E2E account lookup failed.");
  account.userId = user.id;
}

async function provisionApprovedRunner(account: TestAccount) {
  const userId = account.userId;
  if (!userId) throw new Error("Runner fixture setup failed.");

  const fixtureSuffix = randomBytes(8).toString("hex");
  const { data: kyc, error: submissionError } = await admin.rpc(
    "submit_runner_kyc_atomic",
    {
      p_user_id: userId,
      p_full_name: "ERS E2E Runner",
      p_phone: `e2e-${fixtureSuffix}`,
      p_bvn: `e2e-${fixtureSuffix}`,
      p_bank_code: "e2e",
      p_account_number: `e2e-${fixtureSuffix}`,
      p_account_name: "ERS E2E Runner",
    },
  );
  requireNoError(submissionError);
  if (!kyc || typeof kyc !== "object" || !("id" in kyc)) {
    throw new Error("Runner KYC fixture setup failed.");
  }

  const { error: approvalError } = await admin.rpc(
    "approve_runner_kyc_atomic",
    { p_kyc_id: kyc.id },
  );
  requireNoError(approvalError);
}

async function setProfileRole(account: TestAccount, role: string) {
  const userId = account.userId;
  if (!userId) throw new Error("Profile fixture setup failed.");

  const { error } = await admin
    .from("profiles")
    .update({ role })
    .eq("id", userId);
  requireNoError(error);
}

async function deleteAccountByEmail(email: string) {
  const { data, error: listError } = await admin.auth.admin.listUsers({
    page: 1,
    perPage: 1000,
  });
  requireNoError(listError);
  const user = data.users.find((candidate) => candidate.email === email);
  if (!user) return;

  for (const table of ["kyc_profiles", "runners", "users", "profiles"]) {
    const column = table === "kyc_profiles" ? "user_id" : "id";
    const { error } = await admin.from(table).delete().eq(column, user.id);
    requireNoError(error);
  }

  const { error: deleteError } = await admin.auth.admin.deleteUser(user.id);
  requireNoError(deleteError);
}

async function createCustomerThroughSignup(page: Page) {
  const account = makeAccount();
  await page.goto("/signup");
  await page.getByLabel("Name").fill("ERS E2E Customer");
  await page.getByLabel("Email").fill(account.email);
  await page.getByLabel("Password", { exact: true }).fill(account.password);
  await page.getByLabel("Confirm password").fill(account.password);
  await page.getByRole("button", { name: "Create customer account" }).click();
  await expect(
    page.getByRole("heading", { name: "Check your email" }),
  ).toBeVisible();
  return account;
}

async function mailboxMessages(
  request: APIRequestContext,
  email: string,
): Promise<Array<{ id: string }>> {
  const mailpitResponse = await request.get(`${inbucketUrl}/api/v1/messages`, {
    timeout: 3_000,
  });
  if (mailpitResponse.ok()) {
    const result: unknown = await mailpitResponse.json();
    const records =
      result &&
      typeof result === "object" &&
      "messages" in result &&
      Array.isArray(result.messages)
        ? result.messages
        : [];
    return records.flatMap((message): Array<{ id: string }> => {
      if (!message || typeof message !== "object") return [];
      const id =
        "ID" in message && typeof message.ID === "string"
          ? message.ID
          : "id" in message && typeof message.id === "string"
            ? message.id
            : null;
      const recipients: unknown[] =
        "To" in message && Array.isArray(message.To)
          ? message.To.map((recipient: unknown) =>
              recipient &&
              typeof recipient === "object" &&
              "Address" in recipient
                ? recipient.Address
                : recipient,
            )
          : "to" in message && Array.isArray(message.to)
            ? message.to
            : [];
      const matches = recipients.some((recipient: unknown) => {
        const address =
          recipient && typeof recipient === "object" && "Address" in recipient
            ? recipient.Address
            : recipient;
        return (
          typeof address === "string" &&
          address.toLowerCase() === email.toLowerCase()
        );
      });
      return id && matches ? [{ id }] : [];
    });
  }

  const mailbox = email.split("@", 1)[0];
  for (const mailboxName of [mailbox, email]) {
    const response = await request.get(
      `${inbucketUrl}/api/v1/mailbox/${encodeURIComponent(mailboxName)}`,
      { timeout: 3_000 },
    );
    if (!response.ok()) continue;

    const result: unknown = await response.json();
    if (Array.isArray(result)) {
      return result.filter(
        (message): message is { id: string } =>
          Boolean(message) &&
          typeof message === "object" &&
          "id" in message &&
          typeof message.id === "string",
      );
    }
    if (
      result &&
      typeof result === "object" &&
      "messages" in result &&
      Array.isArray(result.messages)
    ) {
      return result.messages.filter(
        (message): message is { id: string } =>
          Boolean(message) &&
          typeof message === "object" &&
          "id" in message &&
          typeof message.id === "string",
      );
    }
  }
  return [];
}

async function verificationLink(
  request: APIRequestContext,
  email: string,
  expectedCount = 1,
) {
  await expect
    .poll(async () => (await mailboxMessages(request, email)).length, {
      timeout: 20_000,
      message: "Expected a verification email in local Inbucket.",
    })
    .toBeGreaterThanOrEqual(expectedCount);

  const messages = await mailboxMessages(request, email);
  for (const message of messages) {
    const detailPaths = [
      `/api/v1/message/${encodeURIComponent(message.id)}`,
      `/api/v1/mailbox/${encodeURIComponent(email.split("@", 1)[0])}/${encodeURIComponent(message.id)}`,
    ];
    for (const detailPath of detailPaths) {
      const detail = await request.get(`${inbucketUrl}${detailPath}`, {
        timeout: 3_000,
      });
      if (!detail.ok()) continue;
      const contentType = detail.headers()["content-type"] ?? "";
      let body = await detail.text();
      if (contentType.includes("json")) {
        const result: unknown = JSON.parse(body);
        body = JSON.stringify(result);
      }
      const candidates = [...body.matchAll(/https?:\/\/[^\s"'<>]+/g)].map(
        ([match]) =>
          match
            .replaceAll("\\/", "/")
            .replaceAll("&amp;", "&")
            .replaceAll("&#x3D;", "=")
            .replace(/[),.;]+$/, ""),
      );
      const link = candidates.find((candidate) =>
        candidate.includes("/auth/v1/verify"),
      );
      if (link) return link;
    }
  }

  if (messages.length < expectedCount) {
    throw new Error(
      "Verification email was not available from local Inbucket.",
    );
  }
  throw new Error("Could not safely extract the local verification link.");
}

async function followVerificationLink(page: Page, link: string) {
  try {
    await page.goto(link, { waitUntil: "domcontentloaded" });
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !error.message.includes("net::ERR_ABORTED")
    ) {
      throw error;
    }
  }

  const readState = async () => {
    const destination = new URL(page.url());
    if (
      destination.pathname === "/customer" ||
      destination.pathname === "/runner"
    ) {
      return "workspace";
    }
    return (await page.locator("h1").first().textContent())?.trim() ?? "";
  };
  await expect
    .poll(readState, { timeout: 15_000 })
    .toMatch(/^(Email verified|workspace)$/);
  return readState();
}

test.describe("local email verification", () => {
  test("customer signup receives a link, establishes a session, and reaches the workspace", async ({
    page,
    request,
    browser,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      const link = await verificationLink(request, account.email);
      const callbackState = await followVerificationLink(page, link);

      const cookies = await page.context().cookies(appUrl);
      expect(cookies.some((cookie) => cookie.name.startsWith("sb-"))).toBe(
        true,
      );

      if (callbackState === "Email verified") {
        await page.getByRole("link", { name: "Continue to ERS" }).click();
      }
      await expect(page).toHaveURL(/\/customer$/);
      await expect(page.getByText("ERS CUSTOMER")).toBeVisible();
      await page.reload();
      await expect(page.getByText("ERS CUSTOMER")).toBeVisible();

      await page.goto("/verify-email");
      await expect(page).toHaveURL(/\/customer$/);

      const replayContext = await browser.newContext();
      try {
        const replayPage = await replayContext.newPage();
        await replayPage.goto(link);
        await expect(
          replayPage.getByRole("heading", {
            name: "Verification link unavailable",
          }),
        ).toBeVisible();
      } finally {
        await replayContext.close();
      }
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("customer workspace routes load, refresh, and navigate across responsive viewports", async ({
    page,
    request,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      const link = await verificationLink(request, account.email);
      const callbackState = await followVerificationLink(page, link);
      if (callbackState === "Email verified") {
        await page.getByRole("link", { name: "Continue to ERS" }).click();
      }
      await expect(page).toHaveURL(/\/customer$/);

      const navigation = page.getByRole("navigation", {
        name: "Customer workspace",
      });
      const destinations = [
        { label: "Overview", href: "/customer", heading: /Welcome back/ },
        { label: "My Errands", href: "/customer/errands", heading: "My Errands" },
        { label: "Wallet", href: "/customer/wallet", heading: "Wallet" },
        {
          label: "Transactions",
          href: "/customer/transactions",
          heading: "Transactions",
        },
        {
          label: "Profile and Settings",
          href: "/customer/profile",
          heading: "Profile and Settings",
        },
      ];

      const expectDestination = async ({
        label,
        href,
        heading,
      }: (typeof destinations)[number]) => {
        await expect(page).toHaveURL(new RegExp(`${href}$`));
        await expect(
          page.getByRole("heading", { name: heading, level: 1 }),
        ).toBeVisible();
        await expect(
          navigation.getByRole("link", { name: label, exact: true }),
        )
          .toHaveAttribute("href", href);
        await expect(
          navigation.getByRole("link", { name: label, exact: true }),
        ).toHaveAttribute("aria-current", "page");
      };

      for (const destination of destinations) {
        await page.goto(destination.href);
        await expectDestination(destination);
        await page.reload();
        await expectDestination(destination);
      }

      await page.goto("/workspace?error=access");
      await expect(page).toHaveURL(/\/customer$/);
      await page.reload();
      await expect(page).toHaveURL(/\/customer$/);

      await page.goto("/customer");
      for (const width of [393, 430, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await expect(navigation.getByRole("link")).toHaveCount(5);

        const dimensions = await page.evaluate(() => {
          const nav = document.querySelector(
            'nav[aria-label="Customer workspace"]',
          );
          if (!nav) throw new Error("Customer section navigation is missing.");
          return {
            pageWidth: document.documentElement.scrollWidth,
            viewportWidth: window.innerWidth,
            navigationWidth: nav.clientWidth,
            navigationContentWidth: nav.scrollWidth,
          };
        });
        expect(dimensions.pageWidth).toBeLessThanOrEqual(dimensions.viewportWidth);
        if (width <= 430) {
          expect(dimensions.navigationContentWidth).toBeGreaterThan(
            dimensions.navigationWidth,
          );
        }

        for (const destination of destinations) {
          await navigation
            .getByRole("link", {
              name: destination.label,
              exact: true,
            })
            .click();
          await expectDestination(destination);
        }
      }
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("an unverified customer cannot access customer or runner routes", async ({
    page,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      for (const workspace of ["/customer", "/runner"]) {
        await page.goto(workspace);
        await expect(page).toHaveURL(/\/login\?/);
        expect(new URL(page.url()).searchParams.get("next")).toBe(workspace);
        await expect(page.getByText(/ERS (CUSTOMER|RUNNER)/)).toHaveCount(0);
      }

      await page.getByLabel("Email").fill(account.email);
      await page.getByLabel("Password", { exact: true }).fill(account.password);
      await page.getByRole("button", { name: "Sign in" }).click();
      await expect(
        page.getByRole("heading", { name: "Check your email" }),
      ).toBeVisible();
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("a customer without runner approval is redirected away from the runner workspace", async ({
    page,
    request,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      const link = await verificationLink(request, account.email);
      const callbackState = await followVerificationLink(page, link);
      if (callbackState === "Email verified") {
        await page.getByRole("link", { name: "Continue to ERS" }).click();
      }

      await page.goto("/runner");
      await expect(page).toHaveURL(/\/customer$/);
      await expect(page.getByText("ERS CUSTOMER")).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(/\/customer$/);
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("a verified account without a workspace capability receives the access fallback", async ({
    page,
    request,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      const link = await verificationLink(request, account.email);
      const callbackState = await followVerificationLink(page, link);
      if (callbackState === "Email verified") {
        await page.getByRole("link", { name: "Continue to ERS" }).click();
      }
      await expect(page).toHaveURL(/\/customer$/);

      await findAccountId(account);
      await setProfileRole(account, "admin");
      await page.goto("/customer");
      await expect(page).toHaveURL(/\/workspace\?error=access$/);
      await expect(
        page.getByRole("heading", { name: "Workspace access unavailable" }),
      ).toBeVisible();
      await page.reload();
      await expect(page).toHaveURL(/\/workspace\?error=access$/);
      await expect(
        page.getByRole("heading", { name: "Workspace access unavailable" }),
      ).toBeVisible();
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("resend succeeds and presents a generic response when rate limited", async ({
    page,
    request,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      await expect
        .poll(
          async () => (await mailboxMessages(request, account.email)).length,
        )
        .toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 2_100));

      const statuses: number[] = [];
      page.on("response", (response) => {
        if (new URL(response.url()).pathname.endsWith("/auth/v1/resend")) {
          statuses.push(response.status());
        }
      });

      await page.getByLabel("Email").fill(account.email);
      await page
        .getByRole("button", { name: "Resend verification email" })
        .click();
      await expect.poll(() => statuses.length).toBe(1);
      expect(statuses[0]).toBe(200);

      await page
        .getByRole("button", { name: "Resend verification email" })
        .click();
      await expect.poll(() => statuses.length).toBe(2);
      expect(statuses[1]).toBe(429);
      await expect(page.getByRole("status")).toContainText(
        "If this address can receive a verification email",
      );
      await expect
        .poll(
          async () => (await mailboxMessages(request, account.email)).length,
        )
        .toBe(2);
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });

  test("invalid signup token hashes show the invalid-link experience", async ({
    page,
  }) => {
    await page.goto("/auth/callback?token_hash=invalid-test-token&type=signup");
    await expect(
      page.getByRole("heading", { name: "Verification link unavailable" }),
    ).toBeVisible();
    await expect(
      page.getByText("That verification link is invalid or expired."),
    ).toBeVisible();
  });

  test("email verification preserves an approved runner's existing capability", async ({
    page,
    request,
  }) => {
    const account = await createCustomerThroughSignup(page);
    try {
      await findAccountId(account);
      await provisionApprovedRunner(account);
      const link = await verificationLink(request, account.email);
      const callbackState = await followVerificationLink(page, link);

      if (callbackState === "Email verified") {
        await page.getByRole("link", { name: "Continue to ERS" }).click();
      }
      await expect(page).toHaveURL(/\/customer$/);
      await expect(page.getByRole("group", { name: "Workspaces" })).toContainText(
        "Runner",
      );
      await page.goto("/runner");
      await expect(page.getByText("ERS RUNNER")).toBeVisible();
      await expect(page.getByRole("group", { name: "Workspaces" })).toContainText(
        "Customer",
      );
      await page.reload();
      await expect(page.getByText("ERS RUNNER")).toBeVisible();
    } finally {
      await deleteAccountByEmail(account.email);
    }
  });
});
