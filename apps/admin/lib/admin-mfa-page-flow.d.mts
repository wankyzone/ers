export interface AdminMfaSession {
  access_token: string;
  user?: { id: string };
}

export interface AdminMfaFactor {
  id: string;
  friendly_name?: string;
  factor_type: "totp" | "phone" | "webauthn";
  status: "verified" | "unverified";
  created_at: string;
  updated_at: string;
  last_challenged_at?: string;
}

export type AdminMfaVerifiedTotpFactor = Omit<
  AdminMfaFactor,
  "factor_type" | "status"
> & {
  factor_type: "totp";
  status: "verified";
};

export interface AdminMfaFactorListResponse {
  data?: {
    all: AdminMfaFactor[];
    totp: AdminMfaVerifiedTotpFactor[];
    phone: Array<
      Omit<AdminMfaFactor, "factor_type" | "status"> & {
        factor_type: "phone";
        status: "verified";
      }
    >;
    webauthn: Array<
      Omit<AdminMfaFactor, "factor_type" | "status"> & {
        factor_type: "webauthn";
        status: "verified";
      }
    >;
  } | null;
  error?: unknown;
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
  | { kind: "verified"; factor: AdminMfaVerifiedTotpFactor }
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
  listFactors: () => Promise<AdminMfaFactorListResponse>;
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
  listFactors: () => Promise<AdminMfaFactorListResponse>;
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
  listFactors: () => Promise<AdminMfaFactorListResponse>;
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
