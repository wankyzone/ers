import supabase from "../supabase.js";
import {
  approveKyc as approveKycWithDb,
  rejectKyc as rejectKycWithDb,
  submitKyc as submitKycWithDb,
} from "./kycWorkflow.js";

export function submitKyc(userId, payload) {
  return submitKycWithDb(supabase, userId, payload);
}

export async function getPendingKycs() {
  const { data, error } = await supabase
    .from("kyc_profiles")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);
  return data;
}

export function approveKyc(kycId) {
  return approveKycWithDb(supabase, kycId);
}

export function rejectKyc(kycId, reason) {
  return rejectKycWithDb(supabase, kycId, reason);
}
