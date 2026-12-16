export type RunnerApplicationStatus = {
  status: "not_applied" | "pending" | "approved" | "rejected";
  has_documents?: boolean;
  rejection_reason?: string;
  rejected_at?: string;
  capabilities: {
    customer: boolean;
    runner: boolean;
  };
};

export type RunnerApplicationDraft = {
  full_name: string;
  phone: string;
  bvn: string;
  nin: string;
  account_number: string;
  account_name: string;
};

export function validateRunnerApplicationDraft(
  draft: RunnerApplicationDraft,
) {
  const fullName = draft.full_name.trim();
  if (fullName.length < 2 || fullName.length > 150) {
    return "Full name must be 2 to 150 characters.";
  }

  const phone = draft.phone.trim();
  const phoneDigits = phone.replace(/\D/g, "");
  if (
    !/^[+]?[\d\s()-]{7,20}$/.test(phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    return "Enter a valid phone number.";
  }
  if (!/^\d{11}$/.test(draft.bvn.trim())) {
    return "BVN must contain exactly 11 digits.";
  }
  if (!/^\d{11}$/.test(draft.nin.trim())) {
    return "NIN must contain exactly 11 digits.";
  }
  if (!/^\d{10}$/.test(draft.account_number.trim())) {
    return "Account number must contain exactly 10 digits.";
  }
  const accountName = draft.account_name.trim();
  if (accountName.length < 2 || accountName.length > 150) {
    return "Account holder name must be 2 to 150 characters.";
  }
  return null;
}

export function getRunnerApplicationView(
  application: RunnerApplicationStatus | null,
):
  | "loading"
  | "form"
  | "document-recovery"
  | "pending-review"
  | "rejected"
  | "approved"
  | "approved-awaiting-access" {
  if (!application) return "loading";
  if (application.capabilities.runner) return "approved";
  if (application.status === "not_applied") return "form";
  if (application.status === "pending") {
    return application.has_documents === false
      ? "document-recovery"
      : "pending-review";
  }
  if (application.status === "rejected") return "rejected";
  return "approved-awaiting-access";
}

export async function submitRunnerApplicationAndUpload(
  submitApplication: () => Promise<void>,
  uploadDocuments: () => Promise<void>,
) {
  await submitApplication();
  try {
    await uploadDocuments();
    return { status: "complete" as const };
  } catch (error) {
    return {
      status: "documents_pending" as const,
      message:
        error instanceof Error
          ? error.message
          : "Document upload failed. Please try again.",
    };
  }
}
