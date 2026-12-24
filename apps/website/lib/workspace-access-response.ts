import { NextResponse } from "next/server.js";
import {
  getAvailableWorkspacePaths,
  getDefaultWorkspacePath,
} from "./customer-auth.ts";
import type { getSignedInAccountAccess } from "./customer-profile.ts";
import type { createSupabaseServerClient } from "./supabase/server.ts";

type WorkspaceAccessDependencies = {
  createSupabaseServerClient: typeof createSupabaseServerClient;
  getSignedInAccountAccess: typeof getSignedInAccountAccess;
};

function jsonResponse(body: unknown, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export async function getWorkspaceAccessResponse(
  dependencies: WorkspaceAccessDependencies,
) {
  try {
    const supabase = await dependencies.createSupabaseServerClient();
    const { user, capabilities, status, code } =
      await dependencies.getSignedInAccountAccess(supabase);
    if (!user) {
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
      if (status === "capability_unavailable") {
        return jsonResponse(
          { error: "Workspace capability service unavailable.", code },
          503,
        );
      }
      if (status === "service_unavailable") {
        return jsonResponse(
          { error: "Authentication service unavailable.", code },
          503,
        );
      }
      return jsonResponse(
        { error: "Invalid or expired access token.", code: code ?? "INVALID_ACCESS_TOKEN" },
        401,
      );
    }

    const workspaces = getAvailableWorkspacePaths(capabilities);
    const defaultWorkspace = getDefaultWorkspacePath(capabilities);
    if (!defaultWorkspace) {
      if (status === "access_denied") {
        return jsonResponse(
          {
            error: "This account does not have workspace access.",
            code: "WORKSPACE_ACCESS_DENIED",
          },
          403,
        );
      }
      return jsonResponse(
        { error: "This account does not have workspace access." },
        403,
      );
    }

    return jsonResponse({ workspaces, defaultWorkspace });
  } catch (error) {
    console.error("Unable to resolve authenticated account workspaces:", error);
    return jsonResponse(
      { error: "Account access is temporarily unavailable." },
      503,
    );
  }
}
