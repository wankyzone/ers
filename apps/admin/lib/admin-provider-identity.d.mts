export type AdminIdentityResult =
  | { ok: true }
  | {
      ok: false;
      redirectTo: "/login" | "/unauthorized";
      signOutFailed: boolean;
    }
  | { stale: true };

export function verifyAdminProviderIdentity(options: {
  verify: () => Promise<{
    success: boolean;
    data?: { role: string };
  }>;
  isCurrent: () => boolean;
  setAuthToken: (token: string | null) => void;
  signOut: (sessionToken: string) => Promise<{ error?: unknown } | void>;
  sessionToken: string;
  onFailure?: (redirectTo: "/login" | "/unauthorized") => void;
}): Promise<AdminIdentityResult>;
