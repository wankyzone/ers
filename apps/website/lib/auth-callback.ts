import { NextResponse, type NextRequest } from "next/server.js";
import type { User } from "@supabase/supabase-js";
import {
  getDefaultWorkspacePath,
  getSafeAuthRedirectPath,
} from "./customer-auth.ts";
import {
  getAccountAccess,
  ensureCustomerProfile,
  isEmailVerified,
  isCustomerRole,
  type CustomerProfile,
} from "./customer-profile.ts";
import type { createSupabaseServerClient } from "./supabase/server.ts";

type CallbackDependencies = {
  createSupabaseServerClient: typeof createSupabaseServerClient;
  ensureCustomerProfile: typeof ensureCustomerProfile;
  getAccountAccess: typeof getAccountAccess;
};

export async function handleAuthCallback(
  request: NextRequest,
  dependencies: CallbackDependencies,
) {
  const code = request.nextUrl.searchParams.get("code");
  const tokenHash = request.nextUrl.searchParams.get("token_hash");
  const verificationType = request.nextUrl.searchParams.get("type");
  const recoveryRequested =
    request.nextUrl.searchParams.get("next") === "/reset-password";
  const invalidLinkPath = recoveryRequested
    ? "/login?error=link"
    : "/verify-email?error=link";

  if ((code && tokenHash) || (!code && (!tokenHash || verificationType !== "signup"))) {
    return NextResponse.redirect(new URL(invalidLinkPath, request.url));
  }

  let supabase;
  try {
    supabase = await dependencies.createSupabaseServerClient(true);
  } catch {
    return NextResponse.redirect(
      new URL("/login?error=configuration", request.url),
    );
  }

  try {
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) {
        return NextResponse.redirect(new URL(invalidLinkPath, request.url));
      }
    } else if (tokenHash && verificationType === "signup") {
      const { error } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "signup",
      });
      if (error) {
        return NextResponse.redirect(new URL(invalidLinkPath, request.url));
      }
    } else {
      return NextResponse.redirect(new URL(invalidLinkPath, request.url));
    }
  } catch {
    return NextResponse.redirect(new URL(invalidLinkPath, request.url));
  }

  let user: User;
  try {
    const { data, error: userError } = await supabase.auth.getUser();
    if (userError || !data.user || !isEmailVerified(data.user)) {
      return NextResponse.redirect(new URL(invalidLinkPath, request.url));
    }
    user = data.user;
  } catch {
    return NextResponse.redirect(new URL(invalidLinkPath, request.url));
  }

  let profile: CustomerProfile;
  try {
    profile = await dependencies.ensureCustomerProfile(supabase, user);
  } catch {
    return NextResponse.redirect(new URL("/login?error=profile", request.url));
  }

  if (!profile || !isCustomerRole(profile.role)) {
    return NextResponse.redirect(new URL("/login?error=access", request.url));
  }

  let capabilities;
  try {
    ({ capabilities } = await dependencies.getAccountAccess(
      supabase,
      user,
    ));
  } catch {
    return NextResponse.redirect(new URL("/login?error=access", request.url));
  }

  const defaultWorkspace = getDefaultWorkspacePath(capabilities);
  if (!defaultWorkspace) {
    return NextResponse.redirect(new URL("/login?error=access", request.url));
  }

  const requestedPath = getSafeAuthRedirectPath(
    request.nextUrl.searchParams.get("next"),
  );
  if (requestedPath === "/reset-password") {
    return NextResponse.redirect(new URL(requestedPath, request.url));
  }

  const destination =
    requestedPath === "/runner/apply"
      ? capabilities.runner
        ? "/runner"
        : capabilities.customer
          ? requestedPath
          : defaultWorkspace
      : requestedPath === "/customer" && capabilities.customer
      ? requestedPath
      : requestedPath === "/runner" && capabilities.runner
        ? requestedPath
        : defaultWorkspace;
  const verificationSuccess = new URL("/verify-email", request.url);
  verificationSuccess.searchParams.set("verified", "1");
  verificationSuccess.searchParams.set("next", destination);
  return NextResponse.redirect(verificationSuccess);
}
