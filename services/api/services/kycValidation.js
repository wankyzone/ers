const KYC_FIELDS = [
  "full_name",
  "phone",
  "bvn",
  "bank_code",
  "account_number",
  "account_name",
];

export function parseKycPayload(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return { success: false, message: "KYC submission must be an object." };
  }

  if (Object.keys(payload).some((key) => !KYC_FIELDS.includes(key))) {
    return {
      success: false,
      message: "KYC submission contains unsupported fields.",
    };
  }

  const values = {};
  for (const field of KYC_FIELDS) {
    if (typeof payload[field] !== "string" || !payload[field].trim()) {
      return {
        success: false,
        message: `A valid ${field.replaceAll("_", " ")} is required.`,
      };
    }
    values[field] = payload[field].trim();
  }

  if (values.full_name.length < 2 || values.full_name.length > 150) {
    return { success: false, message: "Full name must be 2 to 150 characters." };
  }
  const phoneDigits = values.phone.replace(/\D/g, "");
  if (
    !/^[+]?[\d\s()-]{7,20}$/.test(values.phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    return { success: false, message: "Enter a valid phone number." };
  }
  if (!/^\d{11}$/.test(values.bvn)) {
    return { success: false, message: "BVN must contain exactly 11 digits." };
  }
  if (!/^\d{11}$/.test(values.bank_code)) {
    return {
      success: false,
      message: "NIN must contain exactly 11 digits.",
    };
  }
  if (!/^\d{10}$/.test(values.account_number)) {
    return {
      success: false,
      message: "Account number must contain exactly 10 digits.",
    };
  }
  if (values.account_name.length < 2 || values.account_name.length > 150) {
    return {
      success: false,
      message: "Account name must be 2 to 150 characters.",
    };
  }

  return { success: true, data: values };
}
