import { getWorkspaceAccessResponse } from "../../../../lib/workspace-access-response";
import { getSignedInAccountAccess } from "../../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export async function GET() {
  return getWorkspaceAccessResponse({
    createSupabaseServerClient,
    getSignedInAccountAccess,
  });
}
