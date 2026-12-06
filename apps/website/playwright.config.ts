import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const websiteDirectory = process.env.E2E_WEBSITE_DIRECTORY;
const supabaseUrl = process.env.E2E_LOCAL_SUPABASE_URL;
const anonKey = process.env.E2E_LOCAL_SUPABASE_ANON_KEY;

if (!websiteDirectory || !supabaseUrl || !anonKey) {
  throw new Error(
    "Run browser tests with `pnpm --filter @ers/website test:e2e`.",
  );
}

const supabaseHostname = new URL(supabaseUrl).hostname;
if (!["127.0.0.1", "localhost", "::1"].includes(supabaseHostname)) {
  throw new Error("Browser E2E requires a loopback Supabase URL.");
}

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["./tests/e2e/safe-reporter.ts"]],
  outputDir: process.env.E2E_RUN_DIRECTORY
    ? path.join(process.env.E2E_RUN_DIRECTORY, "playwright-output")
    : undefined,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:3000",
    browserName: "chromium",
    headless: true,
    screenshot: "off",
    trace: "off",
    video: "off",
  },
});
