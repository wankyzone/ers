import { getSiteUrl, PRODUCTION_SITE_URL } from "./site-config.ts";

type OriginEnvironment = {
  NODE_ENV?: string;
  VERCEL_ENV?: string;
  VERCEL_URL?: string;
  CODESPACES?: string;
  CODESPACE_NAME?: string;
  GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN?: string;
  PORT?: string;
};

function getLocalPort(environment: OriginEnvironment) {
  const port = environment.PORT ?? "3000";
  if (!/^[1-9]\d{0,4}$/.test(port)) return null;

  const parsedPort = Number(port);
  return parsedPort <= 65535 ? parsedPort : null;
}

function getCodespacesOrigin(environment: OriginEnvironment) {
  const name = environment.CODESPACE_NAME;
  const domain = environment.GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN;
  const port = getLocalPort(environment);

  if (
    environment.CODESPACES !== "true" ||
    !name ||
    !/^[a-z\d](?:[a-z\d-]*[a-z\d])?$/i.test(name) ||
    domain !== "app.github.dev" ||
    !port
  ) {
    return null;
  }

  return new URL(`https://${name}-${port}.${domain}`);
}

function getCanonicalOrigin(environment: OriginEnvironment) {
  if (
    environment.VERCEL_ENV === "production" ||
    (environment.NODE_ENV === "production" && !environment.VERCEL_ENV)
  ) {
    return new URL(PRODUCTION_SITE_URL);
  }

  if (environment.CODESPACES === "true") {
    return getCodespacesOrigin(environment);
  }

  if (environment.VERCEL_URL) {
    const deploymentUrl = getSiteUrl(environment);
    return deploymentUrl.hostname === "localhost" ? null : deploymentUrl;
  }

  if (environment.NODE_ENV === "production") return null;

  const port = getLocalPort(environment);
  return port ? new URL(`http://localhost:${port}`) : null;
}

export function isTrustedSameOriginRequest(
  request: Request,
  environment: OriginEnvironment = process.env,
) {
  const originHeader = request.headers.get("origin");
  const hostHeader = request.headers.get("host");
  let origin: URL | null = null;
  if (originHeader) {
    try {
      origin = new URL(originHeader);
    } catch {
      origin = null;
    }
  }

  const canonicalOrigin = getCanonicalOrigin(environment);
  const allowedHostsByOrigin = new Map<string, Set<string>>();
  if (canonicalOrigin) {
    allowedHostsByOrigin.set(
      canonicalOrigin.origin,
      new Set([canonicalOrigin.host.toLowerCase()]),
    );
  }

  const codespacesOrigin = getCodespacesOrigin(environment);
  const codespacesPort = getLocalPort(environment);
  if (codespacesOrigin && codespacesPort && environment.NODE_ENV !== "production") {
    const publicOriginHosts = allowedHostsByOrigin.get(codespacesOrigin.origin);
    publicOriginHosts?.add(`localhost:${codespacesPort}`);
    publicOriginHosts?.add(`127.0.0.1:${codespacesPort}`);
    publicOriginHosts?.add(`[::1]:${codespacesPort}`);

    const localOrigin = new URL(`http://localhost:${codespacesPort}`);
    allowedHostsByOrigin.set(localOrigin.origin, new Set([localOrigin.host.toLowerCase()]));
  }

  let failedPredicate: string | null = null;
  if (!originHeader) failedPredicate = "origin_missing";
  else if (!hostHeader) failedPredicate = "host_missing";
  else if (!origin) failedPredicate = "origin_malformed";
  else if (origin.origin !== originHeader) failedPredicate = "origin_not_serialized";
  else if (!canonicalOrigin) failedPredicate = "canonical_origin_unavailable";
  else if (!allowedHostsByOrigin.has(origin.origin)) {
    failedPredicate = "origin_not_allowed";
  } else if (!allowedHostsByOrigin.get(origin.origin)?.has(hostHeader.toLowerCase())) {
    failedPredicate = "host_not_allowed";
  }

  return failedPredicate === null;
}
