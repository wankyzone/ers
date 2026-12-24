import { parseKycPayload } from "./kycValidation.js";

export async function submitKyc(db, userId, payload) {
  const parsed = parseKycPayload(payload);
  if (!parsed.success) return parsed;

  const { data, error } = await db.rpc("submit_runner_kyc_atomic", {
    p_user_id: userId,
    p_full_name: parsed.data.full_name,
    p_phone: parsed.data.phone,
    p_bvn: parsed.data.bvn,
    p_bank_code: parsed.data.bank_code,
    p_account_number: parsed.data.account_number,
    p_account_name: parsed.data.account_name,
  });
  if (error?.code === "P0001") {
    const message = /rejected/i.test(error.message ?? "")
      ? "Rejected applications require ERS Support review."
      : /approved|verified/i.test(error.message ?? "")
        ? "This account already has an approved Runner application."
        : "This account cannot submit a Runner application.";
    return { success: false, message };
  }
  if (error) throw new Error("Failed to submit KYC application.");
  if (!data) throw new Error("KYC submission returned no result.");

  return {
    success: true,
    message: "KYC application submitted successfully.",
    data: {
      id: data.id,
      user_id: data.user_id,
      status: data.status,
      created_at: data.created_at,
    },
  };
}

export async function approveKyc(db, kycId, verifyDocuments = null) {
  let documentResult;
  if (verifyDocuments) {
    try {
      documentResult = await verifyDocuments(kycId);
    } catch {
      const error = new Error(
        "Unable to verify supporting documents before approval."
      );
      error.status = 503;
      throw error;
    }
  } else {
    const { data: application, error: lookupError } = await db
      .from("kyc_profiles")
      .select("nin_document_url, proof_of_address_url, selfie_url")
      .eq("id", kycId)
      .maybeSingle();
    if (lookupError) {
      throw new Error(
        `Failed to verify KYC documents before approval: ${lookupError.message}`
      );
    }
    if (!application) {
      const error = new Error("KYC application not found.");
      error.status = 404;
      throw error;
    }
    const hasDocument = [
      application.nin_document_url,
      application.proof_of_address_url,
      application.selfie_url,
    ].some((path) => typeof path === "string" && path.trim().length > 0);
    documentResult = {
      success: hasDocument,
      data: { nin: hasDocument ? "document" : null, proofOfAddress: null, selfie: null },
    };
  }
  if (!documentResult.success) {
    const error = new Error(
      "At least one supporting document must be accessible before approval."
    );
    error.status = 409;
    throw error;
  }

  const { data, error } = await db.rpc("approve_runner_kyc_atomic", {
    p_kyc_id: kycId,
  });
  if (error) throw new Error(`Failed to approve KYC: ${error.message}`);
  if (!data) throw new Error("KYC approval returned no result.");

  return {
    success: true,
    message: "KYC approved successfully.",
    data,
  };
}

export async function rejectKyc(db, kycId, reason) {
  if (typeof reason !== "string" || !reason.trim()) {
    return { success: false, message: "Rejection reason is required." };
  }

  const { data, error } = await db.rpc("reject_runner_kyc_atomic", {
    p_kyc_id: kycId,
    p_reason: reason.trim(),
  });
  if (error) throw new Error(`Failed to reject KYC: ${error.message}`);
  if (!data) throw new Error("KYC rejection returned no result.");

  return {
    success: true,
    message: "KYC rejected successfully.",
    data,
  };
}
