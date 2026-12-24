export function getVerifiedTotpFactors(factorsData) {
  return (factorsData?.totp ?? []).filter(
    (factor) => factor.status === "verified",
  );
}

export function getAdminMfaState(factorsData, assuranceData) {
  const verifiedFactors = getVerifiedTotpFactors(factorsData);

  if (verifiedFactors.length === 0) {
    return {
      route: "/mfa/enroll",
      level: assuranceData?.currentLevel ?? null,
      verifiedFactor: null,
    };
  }

  if (assuranceData?.currentLevel !== "aal2") {
    return {
      route: "/mfa/challenge",
      level: assuranceData?.currentLevel ?? null,
      verifiedFactor: verifiedFactors[0],
    };
  }

  return {
    route: "/dashboard",
    level: "aal2",
    verifiedFactor: verifiedFactors[0],
  };
}
