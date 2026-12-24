export interface AdminMfaSession {
  access_token: string;
  user?: { id: string };
}

export type AdminMfaIdentityResult =
  | { kind: "authorized"; session: AdminMfaSession }
  | { kind: "redirect"; route: "/login" | "/unauthorized" }
  | { kind: "error"; message: string }
  | { kind: "stale" };

export function establishAdminMfaPage(options: {
  getSession: () => Promise<AdminMfaSession | null>;
  setAuthToken: (token: string | null) => void;
  verifyAdmin: (
    accessToken: string,
  ) => Promise<{ success: boolean; data?: { role: string } }>;
  signOut: () => Promise<{ error?: unknown } | void>;
  isCurrent?: () => boolean;
}): Promise<AdminMfaIdentityResult>;

export function clearAdminMfaSession(options: {
  setAuthToken: (token: string | null) => void;
  signOut: () => Promise<{ error?: unknown } | void>;
  isCurrent?: () => boolean;
}): Promise<boolean>;

export type TotpEnrollmentResult =
  | { kind: "verified"; factor: { id: string; status: string } }
  | {
      kind: "ready";
      factorId: string;
      challengeId: string;
      qrCode: string | null;
      secret: string | null;
      resumed: boolean;
    }
  | {
      kind: "challenge-failed";
      factorId: string;
      qrCode: string | null;
      secret: string | null;
      resumed: boolean;
    };

export function createTotpEnrollmentChallenge(options: {
  listFactors: () => Promise<{
    data?: { totp?: Array<{ id: string; status: string }> } | null;
    error?: unknown;
  }>;
  enroll: () => Promise<{
    data?: { id: string; totp: { qr_code: string; secret: string } } | null;
    error?: unknown;
  }>;
  challenge: (
    factorId: string,
  ) => Promise<{ data?: { id: string } | null; error?: unknown }>;
}): Promise<TotpEnrollmentResult>;

export function retryTotpChallenge(
  challenge: (
    factorId: string,
  ) => Promise<{ data?: { id: string } | null; error?: unknown }>,
  factorId: string,
): Promise<string>;

export type VerifiedTotpChallengeResult =
  { kind: "enroll" } | { kind: "ready"; factorId: string; challengeId: string };

export function createVerifiedTotpChallenge(options: {
  listFactors: () => Promise<{
    data?: { totp?: Array<{ id: string; status: string }> } | null;
    error?: unknown;
  }>;
  challenge: (
    factorId: string,
  ) => Promise<{ data?: { id: string } | null; error?: unknown }>;
}): Promise<VerifiedTotpChallengeResult>;

export type AdminEnrollmentCompletionResult =
  | { kind: "complete"; accessToken: string }
  | { kind: "stale" }
  | { kind: "invalid-code" }
  | { kind: "verification-error" }
  | { kind: "recovery-required" }
  | { kind: "recovery-unavailable" };

export function completeAdminMfaEnrollment(options: {
  getSession: () => Promise<AdminMfaSession | null>;
  setAuthToken: (token: string | null) => void;
  listFactors: () => Promise<{
    data?: { totp?: Array<{ id: string; status: string }> } | null;
    error?: unknown;
  }>;
  verifyCode: () => Promise<{ error?: unknown } | void>;
  getAssurance: (
    accessToken: string,
  ) => Promise<{
    data?: { currentLevel?: string | null } | null;
    error?: unknown;
  }>;
  navigate: () => void;
  isCurrent?: () => boolean;
}): Promise<AdminEnrollmentCompletionResult>;

export type AdminChallengeCompletionResult =
  | { kind: "complete"; accessToken: string }
  | { kind: "stale" }
  | { kind: "redirect"; route: "/login" | "/unauthorized" }
  | { kind: "error"; message: string }
  | { kind: "invalid-code" }
  | { kind: "verification-error" }
  | { kind: "assurance-failed" };

export function completeAdminMfaChallenge(options: {
  getSession: () => Promise<AdminMfaSession | null>;
  setAuthToken: (token: string | null) => void;
  verifyAdmin: (
    accessToken: string,
  ) => Promise<{ success: boolean; data?: { role: string } }>;
  signOut: () => Promise<{ error?: unknown } | void>;
  verifyCode: () => Promise<{ error?: unknown } | void>;
  getAssurance: (
    accessToken: string,
  ) => Promise<{
    data?: { currentLevel?: string | null } | null;
    error?: unknown;
  }>;
  navigate: () => void;
  isCurrent?: () => boolean;
}): Promise<AdminChallengeCompletionResult>;
