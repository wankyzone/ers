function getStatus(error) {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return null;
  }
  return typeof error.status === "number" ? error.status : null;
}

function isExpiredSession(error) {
  return getStatus(error) === 401;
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
  const factors = await listFactors();
  if (factors.error) throw factors.error;

  const totpFactors = factors.data?.totp ?? [];
  const verified = totpFactors.find((factor) => factor.status === "verified");
  if (verified) return { kind: "verified", factor: verified };

  const pending = totpFactors.find((factor) => factor.status === "unverified");
  if (pending) {
    try {
      const challengeResult = await challenge(pending.id);
      if (challengeResult.error || !challengeResult.data) {
        throw challengeResult.error ?? new Error("Challenge unavailable");
      }
      return {
        kind: "ready",
        factorId: pending.id,
        challengeId: challengeResult.data.id,
        qrCode: null,
        secret: null,
        resumed: true,
      };
    } catch (error) {
      if (isExpiredSession(error)) throw error;
      return {
        kind: "challenge-failed",
        factorId: pending.id,
        qrCode: null,
        secret: null,
        resumed: true,
      };
    }
  }

  const enrolled = await enroll();
  if (enrolled.error || !enrolled.data) {
    throw enrolled.error ?? new Error("Enrollment unavailable");
  }

  const { id: factorId, totp } = enrolled.data;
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
