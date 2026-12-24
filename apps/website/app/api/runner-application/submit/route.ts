import { forwardRunnerApplicationRequest } from "../../../../lib/runner-application-api";
import { isTrustedSameOriginRequest } from "../../../../lib/request-origin";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient(true);
  return forwardRunnerApplicationRequest(request, "submit", {
    supabase,
    apiBaseUrl: process.env.ERS_API_BASE_URL,
    isTrustedOrigin: isTrustedSameOriginRequest,
  });
}
