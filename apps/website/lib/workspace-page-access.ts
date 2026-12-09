import { getDefaultWorkspacePath } from "./customer-auth.ts";
import type {
  SignedInAccountAccess,
  Workspace,
  getSignedInAccountAccess,
  requireWorkspaceUser,
} from "./customer-profile.ts";
import type { createSupabaseServerClient } from "./supabase/server.ts";

type WorkspacePageDependencies = {
  createSupabaseServerClient: typeof createSupabaseServerClient;
  getSignedInAccountAccess: typeof getSignedInAccountAccess;
};

export type WorkspacePageAccess =
  | { kind: "redirect"; destination: "/customer" | "/runner" }
  | { kind: "unauthenticated" }
  | { kind: "email-not-verified" }
  | { kind: "profile-missing" }
  | { kind: "no-access"; requestedError: boolean }
  | { kind: "capability-unavailable" }
  | { kind: "temporary-error" };

type WorkspaceLayoutAccess = Awaited<ReturnType<typeof requireWorkspaceUser>>;

export type WorkspaceLayoutDecision =
  | {
      kind: "allow";
      access: SignedInAccountAccess & { user: NonNullable<SignedInAccountAccess["user"]> };
    }
  | { kind: "redirect"; destination: string };

export function getWorkspacePageAccessState(
  access: SignedInAccountAccess,
  requestedError: string | undefined,
): WorkspacePageAccess {
  switch (access.status) {
    case "invalid_authentication":
      return { kind: "unauthenticated" };
    case "email_not_verified":
      return { kind: "email-not-verified" };
    case "profile_missing":
      return { kind: "profile-missing" };
    case "service_unavailable":
      return { kind: "temporary-error" };
    case "capability_unavailable":
      if (access.user && access.capabilities.customer) {
        return { kind: "redirect", destination: "/customer" };
      }
      return { kind: "capability-unavailable" };
    case "access_denied":
      return { kind: "no-access", requestedError: requestedError === "access" };
    case "authenticated": {
      if (!access.user) return { kind: "unauthenticated" };
      const destination = getDefaultWorkspacePath(access.capabilities);
      if (destination) return { kind: "redirect", destination };
      return { kind: "no-access", requestedError: requestedError === "access" };
    }
  }
}

export function getWorkspaceLayoutDecision(
  access: WorkspaceLayoutAccess,
  workspace: Workspace,
): WorkspaceLayoutDecision {
  switch (access.status) {
    case "invalid_authentication":
      return { kind: "redirect", destination: `/login?next=/${workspace}` };
    case "email_not_verified":
      return { kind: "redirect", destination: `/verify-email?next=/${workspace}` };
    case "profile_missing":
      return { kind: "redirect", destination: "/workspace?error=profile" };
    case "service_unavailable":
      return { kind: "redirect", destination: "/workspace?error=unavailable" };
    case "capability_unavailable":
      if (
        workspace === "customer" &&
        access.user &&
        access.capabilities.customer
      ) {
        return { kind: "allow", access: { ...access, user: access.user } };
      }
      return { kind: "redirect", destination: "/workspace?error=capability" };
    case "access_denied":
      return { kind: "redirect", destination: "/workspace?error=access" };
    case "authenticated":
      if (!access.user) {
        return { kind: "redirect", destination: `/login?next=/${workspace}` };
      }
      if (access.capabilities[workspace]) {
        return { kind: "allow", access: { ...access, user: access.user } };
      }
      if (access.capabilities[workspace === "customer" ? "runner" : "customer"]) {
        return {
          kind: "redirect",
          destination: workspace === "customer" ? "/runner" : "/customer",
        };
      }
      return { kind: "redirect", destination: "/workspace?error=access" };
  }
}

export async function resolveWorkspacePageAccess(
  dependencies: WorkspacePageDependencies,
  requestedError?: string,
): Promise<WorkspacePageAccess> {
  try {
    const supabase = await dependencies.createSupabaseServerClient();
    const access = await dependencies.getSignedInAccountAccess(supabase);
    return getWorkspacePageAccessState(access, requestedError);
  } catch (error) {
    console.error("Unable to resolve workspace page access:", error);
    return { kind: "temporary-error" };
  }
}
