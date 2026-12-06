import type { SupabaseClient } from "@supabase/supabase-js";
import { isCustomerRole, requireCustomerUser } from "./customer-profile.ts";

export type CustomerErrandPayload = {
  title: string;
  description: string;
  pickup_location: string;
  delivery_location: string;
  additional_instructions: string | null;
  price: number;
};

type SubmissionDependencies = {
  supabase: SupabaseClient;
  apiBaseUrl: string | undefined;
  isTrustedOrigin: (request: Request) => boolean;
  fetcher?: typeof fetch;
};

const allowedFields = new Set([
  "title",
  "description",
  "pickup_location",
  "delivery_location",
  "additional_instructions",
  "price",
]);

function jsonResponse(body: unknown, status: number) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function parseCustomerErrandPayload(
  value: unknown,
):
  | { success: true; payload: CustomerErrandPayload }
  | { success: false; error: string } {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { success: false, error: "Invalid errand details." };
  }

  const record = value as Record<string, unknown>;
  if (Object.keys(record).some((field) => !allowedFields.has(field))) {
    return { success: false, error: "Invalid errand details." };
  }

  const title =
    typeof record.title === "string" ? record.title.trim() : "";
  const description =
    typeof record.description === "string" ? record.description.trim() : "";
  const pickupLocation =
    typeof record.pickup_location === "string"
      ? record.pickup_location.trim()
      : "";
  const deliveryLocation =
    typeof record.delivery_location === "string"
      ? record.delivery_location.trim()
      : "";
  const instructions =
    typeof record.additional_instructions === "string"
      ? record.additional_instructions.trim()
      : "";

  if (!title || !description || !pickupLocation || !deliveryLocation) {
    return {
      success: false,
      error: "Enter a title, description, pickup location, and delivery location.",
    };
  }

  if (
    record.additional_instructions !== undefined &&
    record.additional_instructions !== null &&
    typeof record.additional_instructions !== "string"
  ) {
    return {
      success: false,
      error: "Additional instructions must be text.",
    };
  }

  if (
    typeof record.price !== "number" ||
    !Number.isSafeInteger(record.price) ||
    record.price <= 0
  ) {
    return {
      success: false,
      error: "Enter a positive whole-number price.",
    };
  }

  return {
    success: true,
    payload: {
      title,
      description,
      pickup_location: pickupLocation,
      delivery_location: deliveryLocation,
      additional_instructions: instructions || null,
      price: record.price,
    },
  };
}

export async function submitCustomerErrand(
  request: Request,
  { supabase, apiBaseUrl, isTrustedOrigin, fetcher = fetch }: SubmissionDependencies,
) {
  if (!isTrustedOrigin(request)) {
    return jsonResponse({ error: "Invalid request origin." }, 403);
  }

  const { user, profile, status, code } = await requireCustomerUser(supabase);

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
      { error: "Authentication service unavailable.", code },
      503,
    );
  }

  if (profile && !isCustomerRole(profile.role)) {
    return jsonResponse(
      { error: "This account does not have customer access." },
      403,
    );
  }

  if (!user || !profile) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  const idempotencyKey = request.headers.get("Idempotency-Key")?.trim();
  if (!idempotencyKey) {
    return jsonResponse({ error: "Idempotency-Key header is required." }, 400);
  }

  let requestBody: unknown;
  try {
    requestBody = await request.json();
  } catch {
    return jsonResponse({ error: "Invalid request body." }, 400);
  }

  const parsed = parseCustomerErrandPayload(requestBody);
  if (!parsed.success) {
    return jsonResponse({ error: parsed.error }, 400);
  }

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession();
  const session = sessionData.session;
  if (
    sessionError ||
    !session ||
    session.user.id !== user.id ||
    !session.access_token
  ) {
    return jsonResponse({ error: "Authentication required." }, 401);
  }

  if (!apiBaseUrl) {
    return jsonResponse({ error: "Errand service is not configured." }, 503);
  }

  let apiUrl: URL;
  try {
    apiUrl = new URL("/api/errands", apiBaseUrl);
  } catch {
    return jsonResponse({ error: "Errand service is not configured." }, 503);
  }

  if (apiUrl.protocol !== "http:" && apiUrl.protocol !== "https:") {
    return jsonResponse({ error: "Errand service is not configured." }, 503);
  }

  let upstream: Response;
  try {
    upstream = await fetcher(apiUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.access_token}`,
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(parsed.payload),
      cache: "no-store",
      redirect: "error",
    });
  } catch (error) {
    console.error("Customer errand API request failed:", error);
    return jsonResponse({ error: "Errand service is unavailable." }, 502);
  }

  const upstreamText = await upstream.text();
  let upstreamBody: unknown;
  try {
    upstreamBody = upstreamText ? JSON.parse(upstreamText) : null;
  } catch {
    return jsonResponse({ error: "Invalid response from errand service." }, 502);
  }

  if (!upstream.ok) {
    const body =
      upstreamBody && typeof upstreamBody === "object"
        ? (upstreamBody as Record<string, unknown>)
        : {};
    const message =
      typeof body.error === "string"
        ? body.error
        : typeof body.message === "string"
          ? body.message
          : "Unable to create errand.";
    const status = upstream.status >= 500 ? 502 : upstream.status;
    return jsonResponse({ error: message }, status);
  }

  if (
    !upstreamBody ||
    typeof upstreamBody !== "object" ||
    Array.isArray(upstreamBody) ||
    typeof (upstreamBody as Record<string, unknown>).id !== "string"
  ) {
    return jsonResponse({ error: "Invalid response from errand service." }, 502);
  }

  return jsonResponse(upstreamBody, upstream.status);
}
