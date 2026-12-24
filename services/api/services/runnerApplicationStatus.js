const APPLICATION_STATUSES = new Set([
  "pending",
  "approved",
  "rejected",
]);

export async function getRunnerApplicationStatus(db, userId, capabilities) {
  if (!userId) {
    throw new Error("Authenticated user ID is required.");
  }

  const { data, error } = await db
    .from("kyc_profiles")
    .select(
      "status, rejection_reason, rejected_at, nin_document_url, proof_of_address_url, selfie_url"
    )
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw new Error(`Failed to load runner application status: ${error.message}`);
  }

  if (!data) {
    return {
      status: "not_applied",
      capabilities,
    };
  }

  if (!APPLICATION_STATUSES.has(data.status)) {
    throw new Error("Runner application has an unsupported status.");
  }

  return {
    status: data.status,
    ...(data.status === "pending"
      ? {
          has_documents: [
            data.nin_document_url,
            data.proof_of_address_url,
            data.selfie_url,
          ].some((path) => typeof path === "string" && path.trim().length > 0),
        }
      : {}),
    ...(data.status === "rejected" && data.rejection_reason
      ? { rejection_reason: data.rejection_reason }
      : {}),
    ...(data.status === "rejected" && data.rejected_at
      ? { rejected_at: data.rejected_at }
      : {}),
    capabilities,
  };
}
