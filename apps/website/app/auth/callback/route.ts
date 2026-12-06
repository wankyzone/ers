import type { NextRequest } from "next/server";
import { handleAuthCallback } from "../../../lib/auth-callback";
import {
  getAccountAccess,
  ensureCustomerProfile,
} from "../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../lib/supabase/server";

export async function GET(request: NextRequest) {
  return handleAuthCallback(request, {
    createSupabaseServerClient,
    ensureCustomerProfile,
    getAccountAccess,
  });
}
