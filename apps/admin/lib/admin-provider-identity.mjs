function getStatus(error) {
  if (typeof error !== "object" || error === null || !("status" in error)) {
    return null;
  }
  return typeof error.status === "number" ? error.status : null;
}

export async function verifyAdminProviderIdentity({
  verify,
  isCurrent,
  setAuthToken,
  signOut,
  sessionToken,
  onFailure,
}) {
  let redirectTo = "/login";
  try {
    const identity = await verify();
    if (!isCurrent()) return { stale: true };

    if (identity?.success) {
      if (
        identity.data?.role === "admin" ||
        identity.data?.role === "super_admin"
      ) {
        return { ok: true };
      }
      redirectTo = "/unauthorized";
    }
  } catch (error) {
    if (!isCurrent()) return { stale: true };
    if (getStatus(error) === 403) redirectTo = "/unauthorized";
  }

  if (!isCurrent()) return { stale: true };
  onFailure?.(redirectTo);
  setAuthToken(null);

  let signOutError = null;
  try {
    const result = await signOut(sessionToken);
    signOutError = result?.error ?? null;
  } catch {
    signOutError = new Error("Unable to sign out.");
  }

  if (!isCurrent()) return { stale: true };

  return { ok: false, redirectTo, signOutFailed: Boolean(signOutError) };
}
