import { isTrustedSameOriginRequest } from "../../../lib/request-origin";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import { submitCustomerErrand } from "../../../lib/customer-errand-submission";

export async function POST(request: Request) {
  if (!isTrustedSameOriginRequest(request)) {
    return Response.json(
      { error: "Invalid request origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } },
    );
  }

  const supabase = await createSupabaseServerClient(true);

  return submitCustomerErrand(request, {
    supabase,
    apiBaseUrl: process.env.ERS_API_BASE_URL,
    isTrustedOrigin: isTrustedSameOriginRequest,
  });
}
