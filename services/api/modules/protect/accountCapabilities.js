const CUSTOMER_PROFILE_ROLES = new Set(["client", "runner"]);

export function resolveAccountCapabilities(profile, runnerRecord, kycRecord) {
  const isCustomer = CUSTOMER_PROFILE_ROLES.has(profile?.role);
  const isRunner =
    isCustomer &&
    profile?.verified === true &&
    runnerRecord?.id === profile?.id &&
    kycRecord?.status === "approved";

  return {
    customer: isCustomer,
    runner: isRunner,
  };
}
