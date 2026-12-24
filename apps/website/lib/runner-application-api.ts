import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getSignedInAccountAccess,
  isCustomerRole,
} from "./customer-profile.ts";

type RunnerApplicationEndpoint = "status" | "submit";

type Dependencies = {
  supabase: SupabaseClient;
  apiBaseUrl: string | undefined;
  isTrustedOrigin: (request: Request) => boolean;
  fetcher?: typeof fetch;
};

const ENDPOINTS: Record<RunnerApplicationEndpoint, { method: string; path: string }> = {
  status: { method: "GET", path: "/api/kyc/status" },
  submit: { method: "POST", path: "/api/kyc/verify" },
};

const APPLICATION_STATUSES = new Set([
  "not_applied",
  "pending",
  "approved",
  "rejected",
]);

function jsonResponse(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function customerAccessError(status: string) {
  if (status === "email_not_verified") {
    return jsonResponse(
      { error: "Email verification is required.", code: "EMAIL_NOT_VERIFIED" },
      403,
    );
  }
  if (status === "profile_missing") {
    return jsonResponse(
      { error: "Application user not found.", code: "APPLICATION_PROFILE_MISSING" },
      403,
    );
  }
  if (status === "service_unavailable") {
    return jsonResponse(
      { error: "Authentication service unavailable." },
      503,
    );
  }
  if (status === "access_denied") {
    return jsonResponse(
      { error: "This account does not have Customer access." },
      403,
    );
  }
  return jsonResponse({ error: "Authentication required." }, 401);
}

async function parseRequestBody(
  request: Request,
  endpoint: RunnerApplicationEndpoint,
) {
  if (endpoint === "submit") {
    try {
      const body: unknown = await request.json();
      if (!body || typeof body !== "object" || Array.isArray(body)) {
        return { error: jsonResponse({ error: "Invalid application details." }, 400) };
      }
      return { body: JSON.stringify(body), contentType: "application/json" };
    } catch {
      return { error: jsonResponse({ error: "Invalid application details." }, 400) };
    }
  }

  return {};
}

export async function forwardRunnerApplicationRequest(
  request: Request,
  endpoint: RunnerApplicationEndpoint,
  {
    supabase,
    apiBaseUrl,
    isTrustedOrigin,
    fetcher = fetch,
  }: Dependencies,
) {
  const config = ENDPOINTS[endpoint];
  if (request.method !== config.method) {
    return jsonResponse({ error: "Method not allowed." }, 405);
  }
  if (request.method !== "GET" && !isTrustedOrigin(request)) {
    return jsonResponse({ error: "Invalid request origin." }, 403);
  }

  const access = await getSignedInAccountAccess(supabase);
  if (
    !access.user ||
    !access.profile ||
    access.profile.id !== access.user.id ||
    !isCustomerRole(access.profile.role) ||
    !access.capabilities.customer
  ) {
    return customerAccessError(access.status);
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  const session = sessionData.session;
  if (
    sessionError ||
    !session ||
    session.user.id !== access.user.id ||
    !session.access_token
  ) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  if (!apiBaseUrl) {
    return jsonResponse({ error: "Runner application service is not configured." }, 503);
  }

  let apiUrl: URL;
  try {
    apiUrl = new URL(config.path, apiBaseUrl);
  } catch {
    return jsonResponse({ error: "Runner application service is not configured." }, 503);
  }
  if (
    apiUrl.protocol !== "https:" &&
    !(process.env.NODE_ENV !== "production" && apiUrl.protocol === "http:")
  ) {
    return jsonResponse({ error: "Runner application service is not configured." }, 503);
  }

  const parsed = await parseRequestBody(request, endpoint);
  if (parsed.error) return parsed.error;

  const headers = new Headers({
    Authorization: `Bearer ${session.access_token}`,
  });
  if (parsed.contentType) headers.set("Content-Type", parsed.contentType);

  let upstream: Response;
  try {
    upstream = await fetcher(apiUrl, {
      method: config.method,
      headers,
      ...(parsed.body === undefined ? {} : { body: parsed.body }),
      cache: "no-store",
      redirect: "error",
    });
  } catch {
    return jsonResponse({ error: "Runner application service is unavailable." }, 502);
  }

  let body: unknown;
  try {
    body = await upstream.json();
  } catch {
    return jsonResponse({ error: "Invalid response from Runner application service." }, 502);
  }

  if (!upstream.ok) {
    const record =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    const message =
      typeof record.message === "string"
        ? record.message
        : typeof record.error === "string"
          ? record.error
          : "Unable to process the Runner application.";
    return jsonResponse(
      { success: false, message },
      upstream.status >= 500 ? 502 : upstream.status,
    );
  }

  if (endpoint === "status") {
    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !APPLICATION_STATUSES.has(String((body as Record<string, unknown>).status))
    ) {
      return jsonResponse(
        { error: "Invalid application status response." },
        502,
      );
    }
    const record = body as Record<string, unknown>;
    const capabilities = record.capabilities;
    if (
      !capabilities ||
      typeof capabilities !== "object" ||
      typeof (capabilities as Record<string, unknown>).customer !== "boolean" ||
      typeof (capabilities as Record<string, unknown>).runner !== "boolean"
    ) {
      return jsonResponse(
        { error: "Invalid application status response." },
        502,
      );
    }
    return jsonResponse(
      {
        status: record.status,
        ...(typeof record.has_documents === "boolean"
          ? { has_documents: record.has_documents }
          : {}),
        ...(typeof record.rejection_reason === "string"
          ? { rejection_reason: record.rejection_reason }
          : {}),
        ...(typeof record.rejected_at === "string"
          ? { rejected_at: record.rejected_at }
          : {}),
        capabilities: {
          customer: (capabilities as Record<string, boolean>).customer,
          runner: (capabilities as Record<string, boolean>).runner,
        },
      },
      upstream.status,
    );
  }

  const record =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : {};
  return jsonResponse(
    {
      success: record.success === true,
      ...(typeof record.message === "string" ? { message: record.message } : {}),
      ...(record.data && typeof record.data === "object"
        ? {
            data: {
              ...(typeof (record.data as Record<string, unknown>).id === "string"
                ? { id: (record.data as Record<string, unknown>).id }
                : {}),
              ...(typeof (record.data as Record<string, unknown>).status === "string"
                ? { status: (record.data as Record<string, unknown>).status }
                : {}),
            },
          }
        : {}),
    },
    upstream.status,
  );
}
