import type { SupabaseClient } from "@supabase/supabase-js";
import type { AccountCapabilities } from "./customer-profile";

type AuthClient = SupabaseClient["auth"];

export type WorkspacePath = "/customer" | "/runner";
export type AuthRedirectPath =
  | WorkspacePath
  | "/runner/apply"
  | "/reset-password";

export const PENDING_VERIFICATION_EMAIL_KEY = "ers.pendingVerificationEmail";

export function getAvailableWorkspacePaths(
  capabilities: AccountCapabilities,
): WorkspacePath[] {
  const workspaces: WorkspacePath[] = [];
  if (capabilities.customer) workspaces.push("/customer");
  if (capabilities.runner) workspaces.push("/runner");
  return workspaces;
}

export function getDefaultWorkspacePath(
  capabilities: AccountCapabilities,
): WorkspacePath | null {
  if (capabilities.customer) return "/customer";
  if (capabilities.runner) return "/runner";
  return null;
}

export function getSafeAuthRedirectPath(
  value: string | null,
): AuthRedirectPath {
  return value === "/customer" ||
    value === "/runner" ||
    value === "/runner/apply" ||
    value === "/reset-password"
    ? value
    : "/customer";
}

export function getWorkspaceRedirectPath(
  requestedPath: AuthRedirectPath | null,
  workspaces: readonly WorkspacePath[],
  defaultWorkspace: WorkspacePath | null,
): WorkspacePath | "/runner/apply" | null {
  if (requestedPath === "/runner/apply") {
    if (workspaces.includes("/runner")) return "/runner";
    if (workspaces.includes("/customer")) return "/runner/apply";
    return null;
  }
  if (requestedPath === "/runner") {
    return workspaces.includes("/runner") ? "/runner" : defaultWorkspace;
  }
  if (requestedPath === "/customer") {
    return workspaces.includes("/customer") ? "/customer" : defaultWorkspace;
  }
  return defaultWorkspace;
}

export async function signUpCustomer(
  auth: AuthClient,
  input: {
    email: string;
    password: string;
    fullName: string;
    emailRedirectTo: string;
  },
) {
  return auth.signUp({
    email: input.email,
    password: input.password,
    options: {
      data: { full_name: input.fullName },
      emailRedirectTo: input.emailRedirectTo,
    },
  });
}

export function getSignupOutcome(
  error: { message: string } | null,
  hasSession: boolean,
  emailVerified: boolean,
) {
  if (!error && hasSession && emailVerified) return "authenticated";
  if (!error || /already registered|already exists/i.test(error.message)) {
    return "verification-required";
  }
  return "error";
}

export async function resendCustomerVerification(
  auth: AuthClient,
  email: string,
  emailRedirectTo: string,
) {
  return auth.resend({
    type: "signup",
    email,
    options: { emailRedirectTo },
  });
}

export function getVerificationResendState(
  error: { status?: number } | null,
): "success" | "rate-limited" | "error" {
  if (!error) return "success";
  if (error.status === 429) return "rate-limited";
  return "error";
}

export function getVerificationResendMessage(
  state: "success" | "rate-limited" | "error",
) {
  switch (state) {
    case "success":
    case "rate-limited":
    case "error":
      return "If this address can receive a verification email, a link will be sent. Check your inbox and spam folder. If you requested one recently, wait before trying again.";
  }
}

export async function signInCustomer(
  auth: AuthClient,
  email: string,
  password: string,
) {
  return auth.signInWithPassword({ email, password });
}

export function isEmailConfirmationRequired(message: string) {
  return /not confirmed/i.test(message);
}

export function getLoginErrorMessage(message: string) {
  return isEmailConfirmationRequired(message)
    ? "Verify your email before signing in."
    : "Email or password is incorrect.";
}

export async function requestCustomerPasswordReset(
  auth: AuthClient,
  email: string,
  redirectTo: string,
) {
  return auth.resetPasswordForEmail(email, { redirectTo });
}

export async function updateCustomerPassword(
  auth: AuthClient,
  password: string,
) {
  return auth.updateUser({ password });
}

export async function signOutCustomer(auth: AuthClient) {
  return auth.signOut();
}
