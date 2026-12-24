import supabase from "../supabase.js";
import {
  approveKyc as approveKycWithDb,
  rejectKyc as rejectKycWithDb,
  submitKyc as submitKycWithDb,
} from "./kycWorkflow.js";
import { getRunnerDocuments } from "./storageService.js";

export function submitKyc(userId, payload) {
  return submitKycWithDb(supabase, userId, payload);
}

export async function getPendingKycs() {
  const { data, error } = await supabase
    .from("kyc_profiles")
    .select(
      "id, user_id, full_name, phone, status, created_at, updated_at, bvn, bank_code, account_number, account_name, rejection_reason, rejected_at"
    )
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  if (error) throw new Error(error.message);
  return (data ?? []).map((application) => {
    const bvn = typeof application.bvn === "string" ? application.bvn.trim() : "";
    const bankCode =
      typeof application.bank_code === "string" ? application.bank_code.trim() : "";
    const accountNumber =
      typeof application.account_number === "string"
        ? application.account_number.trim()
        : "";
    return {
      ...application,
      bvn: /^\d{11}$/.test(bvn) ? `•••••••${bvn.slice(-4)}` : null,
      bank_code: /^\d{11}$/.test(bankCode)
        ? `•••••••${bankCode.slice(-4)}`
        : bankCode
          ? "HISTORICAL_LEGACY_VALUE"
          : null,
      account_number: /^\d{10}$/.test(accountNumber)
        ? `••••••${accountNumber.slice(-4)}`
        : null,
    };
  });
}

export function approveKyc(kycId) {
  return approveKycWithDb(supabase, kycId, getRunnerDocuments);
}

export function rejectKyc(kycId, reason) {
  return rejectKycWithDb(supabase, kycId, reason);
}
