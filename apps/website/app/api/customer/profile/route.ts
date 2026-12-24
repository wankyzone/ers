import { NextResponse } from "next/server";
import {
  ensureCustomerProfile,
  isEmailVerified,
  isCustomerRole,
  requireCustomerUser,
  updateCustomerProfileName,
} from "../../../../lib/customer-profile";
import { isTrustedSameOriginRequest } from "../../../../lib/request-origin";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient(true);
  const { user, profile, status, code } = await requireCustomerUser(supabase);
  if (status === "email_not_verified") {
    return NextResponse.json(
      { error: "Email verification is required.", code: "EMAIL_NOT_VERIFIED" },
      { status: 403 },
    );
  }
  if (status === "profile_missing") {
    return NextResponse.json(
      { error: "Application user not found.", code: "APPLICATION_PROFILE_MISSING" },
      { status: 403 },
    );
  }
  if (status === "service_unavailable") {
    return NextResponse.json(
      { error: "Authentication service unavailable.", code },
      { status: 503 },
    );
  }
  if (!user || !profile) {
    return NextResponse.json(
      { error: "Invalid or expired access token.", code: code ?? "INVALID_ACCESS_TOKEN" },
      { status: 401 },
    );
  }

  return NextResponse.json({
    profile: {
      id: profile.id,
      email: user.email ?? null,
      full_name: profile.full_name,
    },
  });
}

export async function POST(request: Request) {
  if (!isTrustedSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient(true);
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    const invalidCodes = new Set(["bad_jwt", "invalid_jwt", "session_expired", "session_not_found", "token_expired", "user_not_found"]);
    if (invalidCodes.has(String(error.code)) || error.name === "AuthInvalidJwtError" || error.name === "AuthSessionMissingError") {
      return NextResponse.json(
        { error: "Invalid or expired access token.", code: "INVALID_ACCESS_TOKEN" },
        { status: 401 },
      );
    }
    return NextResponse.json(
      { error: "Authentication service unavailable.", code: "AUTHENTICATION_SERVICE_UNAVAILABLE" },
      { status: 503 },
    );
  }
  if (!data.user) {
    return NextResponse.json(
      { error: "Invalid or expired access token.", code: "INVALID_ACCESS_TOKEN" },
      { status: 401 },
    );
  }
  if (!isEmailVerified(data.user)) {
    return NextResponse.json(
      { error: "Email verification is required.", code: "EMAIL_NOT_VERIFIED" },
      { status: 403 },
    );
  }

  let profile;
  try {
    profile = await ensureCustomerProfile(supabase, data.user);
  } catch {
    return NextResponse.json(
      { error: "Authentication service unavailable.", code: "AUTHENTICATION_SERVICE_UNAVAILABLE" },
      { status: 503 },
    );
  }
  if (!isCustomerRole(profile.role)) {
    return NextResponse.json(
      { error: "This account does not have customer access." },
      { status: 403 },
    );
  }

  return NextResponse.json({
    profile: {
      id: profile.id,
      email: data.user.email ?? null,
      full_name: profile.full_name,
    },
  });
}

export async function PATCH(request: Request) {
  if (!isTrustedSameOriginRequest(request)) {
    return NextResponse.json({ error: "Invalid request origin." }, { status: 403 });
  }

  const supabase = await createSupabaseServerClient(true);
  const { user, profile, status, code } = await requireCustomerUser(supabase);
  if (status === "email_not_verified") {
    return NextResponse.json(
      { error: "Email verification is required.", code: "EMAIL_NOT_VERIFIED" },
      { status: 403 },
    );
  }
  if (status === "profile_missing") {
    return NextResponse.json(
      { error: "Application user not found.", code: "APPLICATION_PROFILE_MISSING" },
      { status: 403 },
    );
  }
  if (status === "service_unavailable") {
    return NextResponse.json(
      { error: "Authentication service unavailable.", code },
      { status: 503 },
    );
  }
  if (!user || !profile) {
    return NextResponse.json(
      { error: "Invalid or expired access token.", code: code ?? "INVALID_ACCESS_TOKEN" },
      { status: 401 },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 1 ||
    !("full_name" in body) ||
    typeof body.full_name !== "string"
  ) {
    return NextResponse.json({ error: "Enter a valid name." }, { status: 400 });
  }

  const fullName = body.full_name.trim();
  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json(
      { error: "Name must be between 2 and 100 characters." },
      { status: 400 },
    );
  }

  const { data, error } = await updateCustomerProfileName(
    supabase,
    user,
    fullName,
  );

  if (error) {
    return NextResponse.json(
      { error: "Unable to update your profile." },
      { status: 500 },
    );
  }

  return NextResponse.json({ profile: data });
}
