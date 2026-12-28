function getStatus(error) {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return null;
  }
  return typeof error.status === "number" ? error.status : null;
}

function isExpiredSession(error) {
  return getStatus(error) === 401;
}

function getErrorCode(error) {
  if (typeof error !== "object" || error === null || !("code" in error)) {
    return null;
  }
  return typeof error.code === "string" ? error.code : null;
}

function isMfaFactor(factor) {
  return (
    typeof factor === "object" &&
    factor !== null &&
    typeof factor.id === "string" &&
    factor.id.length > 0 &&
    typeof factor.created_at === "string" &&
    typeof factor.updated_at === "string" &&
    (factor.factor_type === "totp" ||
      factor.factor_type === "phone" ||
      factor.factor_type === "webauthn") &&
    (factor.status === "verified" || factor.status === "unverified") &&
    (factor.friendly_name === undefined ||
      typeof factor.friendly_name === "string")
  );
}

function sameMfaFactor(first, second) {
  if (!second) return false;
  return (
    first.id === second.id &&
    first.factor_type === second.factor_type &&
    first.status === second.status &&
    first.friendly_name === second.friendly_name &&
    first.created_at === second.created_at &&
    first.updated_at === second.updated_at &&
    first.last_challenged_at === second.last_challenged_at
  );
}

function hasConsistentFactorCollections(data) {
  const allIds = new Set(data.all.map((factor) => factor.id));
  if (allIds.size !== data.all.length) return false;

  for (const [type, listedFactors] of [
    ["totp", data.totp],
    ["phone", data.phone],
    ["webauthn", data.webauthn],
  ]) {
    const verifiedFactors = data.all.filter(
      (factor) =>
        factor.factor_type === type && factor.status === "verified",
    );
    if (listedFactors.length !== verifiedFactors.length) return false;

    const listedById = new Map(
      listedFactors.map((factor) => [factor.id, factor]),
    );
    if (listedById.size !== listedFactors.length) return false;

    if (
      !verifiedFactors.every((factor) =>
        sameMfaFactor(factor, listedById.get(factor.id)),
      )
    ) {
      return false;
    }
  }
  return true;
}

function readMfaFactors(result) {
  if (!result || typeof result !== "object") {
    throw new Error("Invalid MFA factor list response");
  }
  if (result.error) throw result.error;

  const data = result.data;
  if (
    !data ||
    !Array.isArray(data.all) ||
    !Array.isArray(data.totp) ||
    !Array.isArray(data.phone) ||
    !Array.isArray(data.webauthn) ||
    !data.all.every(isMfaFactor) ||
    !data.totp.every(isMfaFactor) ||
    !data.phone.every(isMfaFactor) ||
    !data.webauthn.every(isMfaFactor) ||
    !hasConsistentFactorCollections(data)
  ) {
    throw new Error("Invalid MFA factor list response");
  }
  return data;
}

async function signOutSafely(signOut) {
  try {
    const result = await signOut();
    return !result?.error;
  } catch {
    return false;
  }
}

export async function clearAdminMfaSession({
  setAuthToken,
  signOut,
  isCurrent = () => true,
}) {
  if (!isCurrent()) return false;
  setAuthToken(null);
  if (!isCurrent()) return false;
  return signOutSafely(signOut);
}

export async function establishAdminMfaPage({
  getSession,
  setAuthToken,
  verifyAdmin,
  signOut,
  isCurrent = () => true,
}) {
  let session;
  try {
    session = await getSession();
  } catch {
    if (!isCurrent()) return { kind: "stale" };
    setAuthToken(null);
    return { kind: "redirect", route: "/login" };
  }

  if (!isCurrent()) return { kind: "stale" };
  if (!session?.access_token) {
    setAuthToken(null);
    return { kind: "redirect", route: "/login" };
  }

  setAuthToken(session.access_token);

  try {
    const identity = await verifyAdmin(session.access_token);
    if (!isCurrent()) return { kind: "stale" };
    if (
      !identity?.success ||
      (identity.data?.role !== "admin" && identity.data?.role !== "super_admin")
    ) {
      await clearAdminMfaSession({ setAuthToken, signOut, isCurrent });
      if (!isCurrent()) return { kind: "stale" };
      return { kind: "redirect", route: "/unauthorized" };
    }

    return { kind: "authorized", session };
  } catch (error) {
    if (!isCurrent()) return { kind: "stale" };
    const status = getStatus(error);
    if (status === 401 || status === 403) {
      await clearAdminMfaSession({ setAuthToken, signOut, isCurrent });
      if (!isCurrent()) return { kind: "stale" };
      return {
        kind: "redirect",
        route: status === 403 ? "/unauthorized" : "/login",
      };
    }

    return {
      kind: "error",
      message: "Unable to verify administrator access. Please retry.",
    };
  }
}

export async function createTotpEnrollmentChallenge({
  listFactors,
  enroll,
  challenge,
}) {
  async function routeExistingFactor(factors) {
    const verified = factors.all.find(
      (factor) =>
        factor.factor_type === "totp" && factor.status === "verified",
    );
    if (verified) return { kind: "verified", factor: verified };

    const pending = factors.all.filter(
      (factor) =>
        factor.factor_type === "totp" &&
        factor.status === "unverified" &&
        factor.friendly_name === "ERS Administrator",
    );
    if (pending.length > 1) {
      throw new Error("ERS_ADMIN_MFA_PENDING_FACTOR_AMBIGUOUS");
    }
    if (pending.length === 0) return null;

    const factor = pending[0];
    try {
      const challengeResult = await challenge(factor.id);
      if (challengeResult.error || !challengeResult.data) {
        throw challengeResult.error ?? new Error("Challenge unavailable");
      }
      return {
        kind: "ready",
        factorId: factor.id,
        challengeId: challengeResult.data.id,
        qrCode: null,
        secret: null,
        resumed: true,
      };
    } catch (error) {
      if (isExpiredSession(error)) throw error;
      return {
        kind: "challenge-failed",
        factorId: factor.id,
        qrCode: null,
        secret: null,
        resumed: true,
      };
    }
  }

  async function recoverEnrollmentConflict() {
    let updatedFactors;
    try {
      updatedFactors = readMfaFactors(await listFactors());
    } catch (error) {
      if (isExpiredSession(error)) throw error;
      throw new Error("ERS_ADMIN_MFA_CONFLICT_UNRESOLVED");
    }

    const recovered = await routeExistingFactor(updatedFactors);
    if (recovered) return recovered;
    throw new Error("ERS_ADMIN_MFA_CONFLICT_UNRESOLVED");
  }

  const factors = readMfaFactors(await listFactors());
  const existing = await routeExistingFactor(factors);
  if (existing) return existing;

  let enrolled;
  try {
    enrolled = await enroll();
  } catch (error) {
    if (getErrorCode(error) !== "mfa_factor_name_conflict") throw error;
    return recoverEnrollmentConflict();
  }
  if (enrolled?.error) {
    if (getErrorCode(enrolled.error) !== "mfa_factor_name_conflict") {
      throw enrolled.error;
    }
    return recoverEnrollmentConflict();
  }
  if (!enrolled?.data) {
    throw new Error("Enrollment unavailable");
  }

  const { id: factorId, totp } = enrolled.data;
  if (
    typeof factorId !== "string" ||
    factorId.length === 0 ||
    !totp ||
    typeof totp.qr_code !== "string" ||
    totp.qr_code.trim().length === 0 ||
    typeof totp.secret !== "string" ||
    totp.secret.trim().length === 0
  ) {
    throw new Error("Invalid MFA enrollment response");
  }
  try {
    const challengeResult = await challenge(factorId);
    if (challengeResult.error || !challengeResult.data) {
      throw challengeResult.error ?? new Error("Challenge unavailable");
    }
    return {
      kind: "ready",
      factorId,
      challengeId: challengeResult.data.id,
      qrCode: totp.qr_code,
      secret: totp.secret,
      resumed: false,
    };
  } catch (error) {
    if (isExpiredSession(error)) throw error;
    return {
      kind: "challenge-failed",
      factorId,
      qrCode: totp.qr_code,
      secret: totp.secret,
      resumed: false,
    };
  }
}

export async function retryTotpChallenge(challenge, factorId) {
  const result = await challenge(factorId);
  if (result.error || !result.data) {
    throw result.error ?? new Error("Challenge unavailable");
  }
  return result.data.id;
}

export async function createVerifiedTotpChallenge({ listFactors, challenge }) {
  const factors = await listFactors();
  if (factors.error) throw factors.error;

  const factor = (factors.data?.totp ?? []).find(
    (item) => item.status === "verified",
  );
  if (!factor) return { kind: "enroll" };

  const result = await challenge(factor.id);
  if (result.error || !result.data) {
    throw result.error ?? new Error("Challenge unavailable");
  }

  return {
    kind: "ready",
    factorId: factor.id,
    challengeId: result.data.id,
  };
}

export async function completeAdminMfaEnrollment({
  getSession,
  setAuthToken,
  listFactors,
  verifyCode,
  getAssurance,
  navigate,
  isCurrent = () => true,
}) {
  let verification;
  try {
    verification = await verifyCode();
  } catch {
    return { kind: "verification-error" };
  }
  if (!isCurrent()) return { kind: "stale" };
  if (verification?.error) return { kind: "invalid-code" };

  async function recoverAfterVerification() {
    try {
      const session = await getSession();
      if (!isCurrent()) return { kind: "stale" };
      if (session?.access_token) {
        setAuthToken(session.access_token);
      } else {
        setAuthToken(null);
      }

      const factors = await listFactors();
      if (!isCurrent()) return { kind: "stale" };
      if (factors.error) return { kind: "recovery-unavailable" };
      const factorIsVerified = (factors.data?.totp ?? []).some(
        (factor) => factor.status === "verified",
      );
      if (factorIsVerified) {
        return { kind: "recovery-required" };
      }
      return { kind: "recovery-unavailable" };
    } catch {
      return isCurrent()
        ? { kind: "recovery-unavailable" }
        : { kind: "stale" };
    }
  }

  let session;
  try {
    session = await getSession();
  } catch {
    return recoverAfterVerification();
  }
  if (!isCurrent()) return { kind: "stale" };
  if (!session?.access_token) return recoverAfterVerification();

  setAuthToken(session.access_token);
  let assurance;
  try {
    assurance = await getAssurance(session.access_token);
  } catch {
    assurance = null;
  }
  if (!isCurrent()) return { kind: "stale" };
  if (assurance?.data?.currentLevel !== "aal2" || assurance.error) {
    return recoverAfterVerification();
  }

  navigate();
  return { kind: "complete", accessToken: session.access_token };
}

export async function completeAdminMfaChallenge({
  getSession,
  setAuthToken,
  verifyAdmin,
  signOut,
  verifyCode,
  getAssurance,
  navigate,
  isCurrent = () => true,
}) {
  const identity = await establishAdminMfaPage({
    getSession,
    setAuthToken,
    verifyAdmin,
    signOut,
    isCurrent,
  });
  if (!isCurrent()) return { kind: "stale" };
  if (identity.kind !== "authorized") return identity;

  let verification;
  try {
    verification = await verifyCode();
  } catch (error) {
    if (getStatus(error) === 401) {
      if (!isCurrent()) return { kind: "stale" };
      await clearAdminMfaSession({ setAuthToken, signOut, isCurrent });
      if (!isCurrent()) return { kind: "stale" };
      return { kind: "redirect", route: "/login" };
    }
    return { kind: "verification-error" };
  }
  if (!isCurrent()) return { kind: "stale" };
  if (verification?.error) {
    if (getStatus(verification.error) === 401) {
      await clearAdminMfaSession({ setAuthToken, signOut, isCurrent });
      if (!isCurrent()) return { kind: "stale" };
      return { kind: "redirect", route: "/login" };
    }
    return { kind: "invalid-code" };
  }

  let session;
  try {
    session = await getSession();
  } catch {
    session = null;
  }
  if (!isCurrent()) return { kind: "stale" };
  if (!session?.access_token) {
    await clearAdminMfaSession({ setAuthToken, signOut, isCurrent });
    if (!isCurrent()) return { kind: "stale" };
    return { kind: "redirect", route: "/login" };
  }

  setAuthToken(session.access_token);
  let assurance;
  try {
    assurance = await getAssurance(session.access_token);
  } catch {
    return { kind: "assurance-failed" };
  }
  if (!isCurrent()) return { kind: "stale" };
  if (assurance.error || assurance.data?.currentLevel !== "aal2") {
    return { kind: "assurance-failed" };
  }

  navigate();
  return { kind: "complete", accessToken: session.access_token };
}
