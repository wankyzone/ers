export type RunnerKycDraft = {
  full_name: string;
  phone: string;
  bvn: string;
  nin: string;
  account_number: string;
  account_name: string;
};

export function validateRunnerKycDraft(form: RunnerKycDraft) {
  const fullName = form.full_name.trim();
  if (fullName.length < 2 || fullName.length > 150) {
    return "Full name must be 2 to 150 characters.";
  }

  const phone = form.phone.trim();
  const phoneDigits = phone.replace(/\D/g, "");
  if (
    !/^[+]?[\d\s()-]{7,20}$/.test(phone) ||
    phoneDigits.length < 7 ||
    phoneDigits.length > 15
  ) {
    return "Enter a valid phone number.";
  }
  if (!/^\d{11}$/.test(form.bvn.trim())) {
    return "BVN must contain exactly 11 digits.";
  }
  if (!/^\d{11}$/.test(form.nin.trim())) {
    return "NIN must contain exactly 11 digits.";
  }
  if (!/^\d{10}$/.test(form.account_number.trim())) {
    return "Account number must contain exactly 10 digits.";
  }
  if (form.account_name.trim().length < 2 || form.account_name.trim().length > 150) {
    return "Account holder name must be 2 to 150 characters.";
  }

  return null;
}
