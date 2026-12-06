import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import {
  cp,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const websiteDirectory = path.resolve(scriptDirectory, "..");
const repositoryDirectory = path.resolve(websiteDirectory, "../..");
const ports = {
  api: 55421,
  database: 55422,
  shadowDatabase: 55420,
  studio: 55423,
  inbox: 55424,
  pooler: 55429,
};
const projectId = `ers-e2e-${randomBytes(5).toString("hex")}`;
const runDirectory = await mkdtemp(path.join(os.tmpdir(), "ers-website-e2e-"));
const projectDirectory = path.join(runDirectory, "supabase-project");
const projectSupabaseDirectory = path.join(projectDirectory, "supabase");
const testWebsiteDirectory = path.join(runDirectory, "apps", "website");
const supabaseUrl = `http://127.0.0.1:${ports.api}`;
const inboxUrl = `http://127.0.0.1:${ports.inbox}`;
let stackMayBeRunning = false;
let websiteServer;

function redactOutput(value) {
  return value
    .replace(
      /([?&](?:token_hash|token|code|access_token|refresh_token|email|password)=)[^&\s"'<>]+/gi,
      "$1[redacted]",
    )
    .replace(
      /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      "[redacted token]",
    )
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[redacted email]")
    .replace(
      /((?:service[_ -]?role|anon|jwt|api)[_ -]?(?:key|secret)?\s*[=:]\s*)\S+/gi,
      "$1[redacted]",
    );
}

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: repositoryDirectory,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    const diagnostics = redactOutput(
      `${result.stderr ?? ""}${result.stdout ?? ""}`,
    )
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(-20)
      .join("\n");
    throw new Error(
      `${command} failed (${result.status ?? "not started"}). ${
        diagnostics || "No safe diagnostic output was available."
      }`,
    );
  }
  return result.stdout;
}

function replaceSetting(contents, section, key, value) {
  const lines = contents.split(/\r?\n/);
  let currentSection = "";
  let replaced = false;

  for (let index = 0; index < lines.length; index += 1) {
    const sectionMatch = lines[index].match(/^\s*\[([^\]]+)\]\s*$/);
    if (sectionMatch) {
      currentSection = sectionMatch[1];
      continue;
    }

    if (currentSection !== section) continue;
    const settingMatch = lines[index].match(
      new RegExp(`^(\\s*${key}\\s*=).*$`),
    );
    if (settingMatch) {
      lines[index] = `${settingMatch[1]} ${value}`;
      replaced = true;
      break;
    }
  }

  if (!replaced) {
    throw new Error("Could not prepare the isolated local Supabase config.");
  }
  return lines.join("\n");
}

function configureIsolatedSupabase(contents) {
  let config = contents.replace(
    /^\s*project_id\s*=\s*".*"\s*$/m,
    `project_id = "${projectId}"`,
  );
  if (!config.includes(`project_id = "${projectId}"`)) {
    throw new Error("Could not prepare the isolated local Supabase project.");
  }

  for (const [section, key, value] of [
    ["api", "port", ports.api],
    ["db", "port", ports.database],
    ["db", "shadow_port", ports.shadowDatabase],
    ["db.seed", "enabled", "false"],
    ["db.pooler", "port", ports.pooler],
    ["realtime", "enabled", "false"],
    ["studio", "port", ports.studio],
    ["studio", "enabled", "false"],
    ["inbucket", "enabled", "true"],
    ["inbucket", "port", ports.inbox],
    ["storage", "enabled", "false"],
    ["auth", "site_url", '"http://localhost:3000"'],
    [
      "auth",
      "additional_redirect_urls",
      '["http://localhost:3000/auth/callback","http://127.0.0.1:3000/auth/callback"]',
    ],
    ["auth.email", "enable_confirmations", "true"],
    ["auth.email", "max_frequency", '"2s"'],
    ["auth.rate_limit", "email_sent", "100"],
    ["analytics", "enabled", "false"],
  ]) {
    config = replaceSetting(config, section, key, String(value));
  }

  return config;
}

function assertLoopbackUrl(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error("Local Supabase did not return a valid API URL.");
  }
  if (
    url.protocol !== "http:" ||
    !["127.0.0.1", "localhost", "::1"].includes(url.hostname) ||
    Number(url.port) !== ports.api
  ) {
    throw new Error(
      "E2E stopped because Supabase is not on the isolated loopback port.",
    );
  }
}

function readStatusValue(status, key) {
  if (!status || typeof status !== "object") return "";
  for (const [name, value] of Object.entries(status)) {
    if (name.toLowerCase() === key.toLowerCase() && typeof value === "string") {
      return value;
    }
    if (value && typeof value === "object") {
      const nested = readStatusValue(value, key);
      if (nested) return nested;
    }
  }
  return "";
}

async function prepareIsolatedWebsite() {
  await mkdir(path.dirname(testWebsiteDirectory), { recursive: true });
  await cp(websiteDirectory, testWebsiteDirectory, {
    recursive: true,
    filter(source) {
      const relativePath = path.relative(websiteDirectory, source);
      const parts = relativePath.split(path.sep);
      return !parts.some(
        (part) =>
          part.startsWith(".env") ||
          [".next", ".turbo", "coverage", "node_modules"].includes(part),
      );
    },
  });
  await symlink(
    path.join(websiteDirectory, "node_modules"),
    path.join(testWebsiteDirectory, "node_modules"),
    "dir",
  );
  await cp(
    path.join(repositoryDirectory, "packages/auth"),
    path.join(runDirectory, "packages/auth"),
    {
      recursive: true,
      filter(source) {
        const relativePath = path.relative(
          path.join(repositoryDirectory, "packages/auth"),
          source,
        );
        return !relativePath
          .split(path.sep)
          .some(
            (part) =>
              part.startsWith(".env") ||
              ["node_modules", ".turbo"].includes(part),
          );
      },
    },
  );
  await symlink(
    path.join(repositoryDirectory, "node_modules"),
    path.join(runDirectory, "node_modules"),
    "dir",
  );
}

async function startWebsiteServer(anonKey) {
  const server = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "dev",
      "--webpack",
      "--hostname",
      "127.0.0.1",
      "--port",
      "3000",
    ],
    {
      cwd: testWebsiteDirectory,
      env: {
        ...process.env,
        NODE_ENV: "development",
        NEXT_TELEMETRY_DISABLED: "1",
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
        NEXT_PUBLIC_SUPABASE_ANON_KEY: anonKey,
        SUPABASE_SERVICE_ROLE_KEY: "",
        E2E_LOCAL_SUPABASE_SERVICE_ROLE_KEY: "",
        ERS_WAITLIST_ADMIN_ENABLED: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  let output = "";
  const appendOutput = (chunk) => {
    output = `${output}${chunk}`.slice(-20_000);
  };
  server.stdout.on("data", appendOutput);
  server.stderr.on("data", appendOutput);
  const exited = new Promise((resolve) => server.once("exit", resolve));

  try {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      if (server.exitCode !== null) {
        throw new Error("The isolated website server exited during startup.");
      }
      try {
        const response = await fetch("http://127.0.0.1:3000/login");
        if (response.status >= 500) {
          throw new Error("The isolated website returned a startup error.");
        }
        if (response.status < 500) return server;
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    throw new Error("The isolated website server did not become ready.");
  } catch (error) {
    if (server.exitCode === null) {
      server.kill("SIGTERM");
      await exited;
    }
    const diagnostics = redactOutput(output).trim();
    throw new Error(
      `${error instanceof Error ? error.message : "The website server failed."}${
        diagnostics ? `\n${diagnostics}` : ""
      }`,
    );
  }
}

async function stopWebsiteServer(server) {
  if (server.exitCode !== null) return;
  const exited = new Promise((resolve) => server.once("exit", resolve));
  server.kill("SIGTERM");
  await exited;
}

async function main() {
  assertLoopbackUrl(supabaseUrl);
  await mkdir(projectSupabaseDirectory, { recursive: true });

  const sharedConfig = await readFile(
    path.join(repositoryDirectory, "supabase/config.toml"),
    "utf8",
  );
  const isolatedConfig = configureIsolatedSupabase(sharedConfig);
  if (!/^\s*enable_confirmations\s*=\s*true\s*$/m.test(isolatedConfig)) {
    throw new Error(
      "Email confirmation is not enabled for the isolated E2E project.",
    );
  }
  await writeFile(
    path.join(projectSupabaseDirectory, "config.toml"),
    isolatedConfig,
  );
  await symlink(
    path.join(repositoryDirectory, "supabase/migrations"),
    path.join(projectSupabaseDirectory, "migrations"),
    "dir",
  );
  await prepareIsolatedWebsite();

  console.log(`Starting disposable local Supabase project ${projectId}.`);
  stackMayBeRunning = true;
  run("pnpm", [
    "exec",
    "supabase",
    "start",
    "--workdir",
    projectDirectory,
    "--exclude",
    "realtime,storage-api,studio,postgres-meta,edge-runtime,logflare,vector,supavisor",
  ]);

  const rawStatus = run("pnpm", [
    "exec",
    "supabase",
    "status",
    "--workdir",
    projectDirectory,
    "-o",
    "json",
  ]);
  let status;
  try {
    status = JSON.parse(rawStatus);
  } catch {
    throw new Error("Could not safely read local Supabase status.");
  }

  const apiUrl = readStatusValue(status, "API_URL");
  assertLoopbackUrl(apiUrl);
  const anonKey = readStatusValue(status, "ANON_KEY");
  const serviceRoleKey = readStatusValue(status, "SERVICE_ROLE_KEY");
  if (!anonKey || !serviceRoleKey) {
    throw new Error(
      "Local Supabase did not provide the required test credentials.",
    );
  }

  websiteServer = await startWebsiteServer(anonKey);

  const testResult = spawnSync(
    "pnpm",
    [
      "--filter",
      "@ers/website",
      "exec",
      "playwright",
      "test",
      "--config",
      "playwright.config.ts",
    ],
    {
      cwd: repositoryDirectory,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        E2E_LOCAL_SUPABASE_URL: apiUrl,
        E2E_LOCAL_SUPABASE_ANON_KEY: anonKey,
        E2E_LOCAL_SUPABASE_SERVICE_ROLE_KEY: serviceRoleKey,
        E2E_INBUCKET_URL: inboxUrl,
        E2E_WEBSITE_DIRECTORY: testWebsiteDirectory,
        E2E_RUN_DIRECTORY: runDirectory,
      },
    },
  );

  const output = `${testResult.stdout ?? ""}${testResult.stderr ?? ""}`;
  if (output.trim()) process.stdout.write(redactOutput(output));
  if (testResult.error || testResult.status !== 0) {
    throw new Error(
      `Browser E2E failed (${testResult.status ?? "not started"}).`,
    );
  }
}

try {
  await main();
} finally {
  try {
    if (websiteServer) await stopWebsiteServer(websiteServer);
    if (stackMayBeRunning) {
      run("pnpm", [
        "exec",
        "supabase",
        "stop",
        "--project-id",
        projectId,
        "--no-backup",
      ]);
    }
  } finally {
    await rm(runDirectory, { recursive: true, force: true });
  }
}
