const AUTHORIZATION_ERROR =
  "This account is not authorized for the administrator portal.";
const GENERAL_ERROR =
  "Unable to sign in or verify administrator access. Please try again.";

function getErrorStatus(error) {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return null;
  }

  return typeof error.status === "number" ? error.status : null;
}

export async function submitAdminLogin({
  authenticate,
  verifyAdminIdentity,
  getMfaRoute,
  setAuthToken,
  signOut,
  navigate,
  setError,
  setIsSubmitting,
}) {
  setError(null);
  setIsSubmitting(true);

  let hasAuthenticatedSession = false;
  let signOutAttempted = false;
  let signOutFailed = false;
  let authorizationFailed = false;

  async function cleanupAuthenticatedSession() {
    setAuthToken(null);
    if (!hasAuthenticatedSession || signOutAttempted) {
      return !signOutFailed;
    }

    signOutAttempted = true;
    try {
      const result = await signOut();
      if (result?.error) throw result.error;
      hasAuthenticatedSession = false;
      return true;
    } catch {
      signOutFailed = true;
      return false;
    }
  }

  try {
    const session = await authenticate();
    if (!session?.access_token) {
      throw new Error("Missing session");
    }

    hasAuthenticatedSession = true;
    setAuthToken(session.access_token);

    const identity = await verifyAdminIdentity();
    if (
      !identity?.success ||
      (identity.data?.role !== "admin" && identity.data?.role !== "super_admin")
    ) {
      authorizationFailed = true;
      const signedOut = await cleanupAuthenticatedSession();
      setError(
        signedOut
          ? AUTHORIZATION_ERROR
          : "Administrator access was denied, but the session could not be ended. Sign out and try again.",
      );
      return;
    }

    const route = await getMfaRoute(session.access_token);
    navigate(route);
  } catch (error) {
    const isAuthorizationFailure =
      authorizationFailed ||
      (hasAuthenticatedSession && getErrorStatus(error) === 403);
    if (hasAuthenticatedSession) await cleanupAuthenticatedSession();

    setError(
      signOutFailed
        ? "Access could not be verified and the session could not be ended. Sign out and try again."
        : isAuthorizationFailure
          ? AUTHORIZATION_ERROR
          : GENERAL_ERROR,
    );
  } finally {
    setIsSubmitting(false);
  }
}
