import { forwardRunnerApplicationRequest } from "../../../../lib/runner-application-api";
import { isTrustedSameOriginRequest } from "../../../../lib/request-origin";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export async function GET(request: Request) {
  const supabase = await createSupabaseServerClient(true);
  return forwardRunnerApplicationRequest(request, "status", {
    supabase,
    apiBaseUrl: process.env.ERS_API_BASE_URL,
    isTrustedOrigin: isTrustedSameOriginRequest,
  });
}
