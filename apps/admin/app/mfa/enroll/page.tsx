"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import { setAuthToken } from "@/lib/api/auth";
import { request } from "@/lib/api/request";
import { getSupabaseClient } from "@/lib/supabase";
import {
  completeAdminMfaEnrollment,
  clearAdminMfaSession,
  createTotpEnrollmentChallenge,
  establishAdminMfaPage,
  retryTotpChallenge,
} from "@/lib/admin-mfa-page-flow.mjs";
import {
  acquireMfaFlowScope,
  createEffectInstanceGuard,
} from "@/lib/admin-mfa-lifecycle.mjs";

export default function AdminMfaEnrollPage() {
  const router = useRouter();
  const effectGeneration = useRef(0);
  const flowScope = useRef<ReturnType<typeof acquireMfaFlowScope> | null>(null);
  const retryInFlight = useRef(false);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [resumedPendingFactor, setResumedPendingFactor] = useState(false);
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [identityVerified, setIdentityVerified] = useState(false);

  const establishIdentity = useCallback(
    async (isCurrent: () => boolean = () => true) => {
      const supabase = getSupabaseClient();
      return establishAdminMfaPage({
        getSession: async () => {
          const { data, error: sessionError } =
            await supabase.auth.getSession();
          if (sessionError) throw sessionError;
          return data.session;
        },
        setAuthToken,
        verifyAdmin: (accessToken: string) =>
          request<{ success: boolean; data?: { role: string } }>(
            "/api/admin/me",
            { headers: { Authorization: `Bearer ${accessToken}` } },
          ),
        signOut: () => supabase.auth.signOut(),
        isCurrent,
      });
    },
    [],
  );

  const redirectExpiredSession = useCallback(async (isCurrent: () => boolean) => {
    await clearAdminMfaSession({
      setAuthToken,
      signOut: () => getSupabaseClient().auth.signOut(),
      isCurrent,
    });
    if (isCurrent()) router.replace("/login");
  }, [router]);

  useEffect(() => {
    const effect = createEffectInstanceGuard(effectGeneration);

    async function prepareEnrollment() {
      try {
        const identity = await establishIdentity(effect.isCurrent);
        if (!effect.isCurrent()) return;
        if (identity.kind === "stale") return;
        if (identity.kind === "redirect") {
          router.replace(identity.route);
          return;
        }
        if (identity.kind === "error") {
          setError(identity.message);
          return;
        }
        setIdentityVerified(true);

        const supabase = getSupabaseClient();
        const scope = acquireMfaFlowScope(identity.session.user?.id ?? identity.session.access_token);
        flowScope.current = scope;
        const enrollment = await scope.enrollOnce(() =>
          createTotpEnrollmentChallenge({
            listFactors: () => supabase.auth.mfa.listFactors(),
            enroll: () =>
              supabase.auth.mfa.enroll({
                factorType: "totp",
                friendlyName: "ERS Administrator",
              }),
            challenge: async (id: string) =>
              scope.challengeOnce(id, async () => {
                const result = await supabase.auth.mfa.challenge({
                  factorId: id,
                });
                if (result.error || !result.data) {
                  throw result.error ?? new Error("Challenge unavailable");
                }
                return result.data.id;
              }).then((id) => ({ data: { id } })),
          }),
        );
        if (!effect.isCurrent()) return;

        if (enrollment.kind === "verified") {
          const assurance =
            await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
          if (!effect.isCurrent()) return;
          router.replace(
            assurance.data?.currentLevel === "aal2"
              ? "/dashboard"
              : "/mfa/challenge",
          );
          return;
        }

        setFactorId(enrollment.factorId);
        setChallengeId(
          enrollment.kind === "ready" ? enrollment.challengeId : null,
        );
        setQrCode(enrollment.qrCode);
        setSecret(enrollment.secret);
        setResumedPendingFactor(enrollment.resumed);
        if (enrollment.kind === "challenge-failed") {
          setError(
            enrollment.resumed
              ? "A setup is already pending for this account, but its challenge could not be started. Retry the challenge; do not start another setup."
              : "Setup was created, but its challenge could not be started. Your setup details remain available; retry the challenge.",
          );
        }
      } catch (caught) {
        const status =
          typeof caught === "object" &&
          caught !== null &&
          "status" in caught &&
          typeof caught.status === "number"
            ? caught.status
            : null;
        if (status === 401) {
          await redirectExpiredSession(effect.isCurrent);
        } else if (effect.isCurrent()) {
          const message =
            caught instanceof Error ? caught.message : "";
          if (message === "ERS_ADMIN_MFA_PENDING_FACTOR_AMBIGUOUS") {
            setError(
              "More than one unfinished ERS administrator setup was found. Contact support before continuing.",
            );
          } else if (message === "ERS_ADMIN_MFA_CONFLICT_UNRESOLVED") {
            setError(
              "An existing ERS administrator setup conflicts with enrollment, but it could not be recovered safely. Retry later or contact support; no factor was removed.",
            );
          } else {
            setError("Unable to prepare administrator MFA. Please retry.");
          }
        }
      } finally {
        if (effect.isCurrent()) setLoading(false);
      }
    }

    void prepareEnrollment();
    return () => {
      effect.cancel();
      flowScope.current?.release();
      flowScope.current = null;
    };
  }, [establishIdentity, redirectExpiredSession, router]);

  async function handleRetryChallenge() {
    if (!factorId || retryInFlight.current) return;
    retryInFlight.current = true;
    const generation = effectGeneration.current;
    const isCurrent = () => effectGeneration.current === generation;
    setError(null);
    setChallengeId(null);
    setCode("");
    setLoading(true);
    try {
      const identity = await establishIdentity(isCurrent);
      if (!isCurrent()) return;
      if (identity.kind === "stale") return;
      if (identity.kind === "redirect") {
        router.replace(identity.route);
        return;
      }
      if (identity.kind === "error") {
        setError(identity.message);
        return;
      }
      setIdentityVerified(true);

      const scope =
        flowScope.current ??
        acquireMfaFlowScope(identity.session.user?.id ?? identity.session.access_token);
      flowScope.current = scope;
      scope.invalidateChallenge(factorId);
      const challengeId = await retryTotpChallenge(
        async (id: string) =>
          scope
            .challengeOnce(id, async () => {
              const result = await getSupabaseClient().auth.mfa.challenge({
                factorId: id,
              });
              if (result.error || !result.data) {
                throw result.error ?? new Error("Challenge unavailable");
              }
              return result.data.id;
            })
            .then((id) => ({ data: { id } })),
        factorId,
      );
      if (!isCurrent()) return;
      setChallengeId(challengeId);
      setError(null);
    } catch (caught) {
      const status =
        typeof caught === "object" &&
        caught !== null &&
        "status" in caught &&
        typeof caught.status === "number"
          ? caught.status
          : null;
      if (status === 401) {
        await redirectExpiredSession(isCurrent);
      } else if (isCurrent()) {
        setChallengeId(null);
        setError(
          "Unable to start the challenge. Check your connection and retry.",
        );
      }
    } finally {
      retryInFlight.current = false;
      if (isCurrent()) setLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!factorId || !challengeId) {
      setError("Start a verification challenge before entering a code.");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      setError("Enter the current six-digit authenticator code.");
      return;
    }

    setSubmitting(true);
    const generation = effectGeneration.current;
    const isCurrent = () => effectGeneration.current === generation;
    try {
      const identity = await establishIdentity(isCurrent);
      if (!isCurrent()) return;
      if (identity.kind === "stale") return;
      if (identity.kind === "redirect") {
        router.replace(identity.route);
        return;
      }
      if (identity.kind === "error") {
        setError(identity.message);
        return;
      }
      setIdentityVerified(true);

      const supabase = getSupabaseClient();
      const result = await completeAdminMfaEnrollment({
        getSession: async () => {
          const { data, error: sessionError } =
            await supabase.auth.getSession();
          if (sessionError) throw sessionError;
          return data.session;
        },
        setAuthToken,
        listFactors: () => supabase.auth.mfa.listFactors(),
        verifyCode: () =>
          supabase.auth.mfa.verify({ factorId, challengeId, code }),
        getAssurance: (accessToken: string) =>
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(accessToken),
        navigate: () => router.replace("/dashboard"),
        isCurrent,
      });
      if (result.kind === "stale") return;
      if (result.kind === "invalid-code") {
        setError(
          "The code was invalid or expired. Generate a new challenge and try again.",
        );
        return;
      }
      if (
        result.kind === "recovery-required" ||
        result.kind === "recovery-unavailable"
      ) {
        setSecret(null);
        setCode("");
        setChallengeId(null);
        flowScope.current?.clearEnrollment();
        if (result.kind === "recovery-required") {
          router.replace("/mfa/challenge");
        } else {
          setError(
            "The code may have been accepted, but MFA status could not be confirmed. Reload this page to re-check status; do not repeat setup.",
          );
        }
        return;
      }
      if (result.kind === "complete") {
        flowScope.current?.clearEnrollment();
      }
      if (result.kind === "verification-error") {
        setError(
          "Unable to verify the code. Check your connection and try again.",
        );
        return;
      }

      setSecret(null);
      setCode("");
    } catch {
      if (isCurrent()) {
        setError(
          "Unable to verify the code. Check your connection and try again.",
        );
      }
    } finally {
      if (isCurrent()) setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <section className="w-full max-w-lg space-y-6 rounded-lg border bg-card p-6">
        {!identityVerified ? (
          <>
            {loading ? <p>Verifying administrator access...</p> : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </>
        ) : (
          <>
            <div>
              <h1 className="text-2xl font-semibold">
                Set up administrator MFA
              </h1>
              <p className="mt-2 text-muted-foreground">
                Add this account to a compatible authenticator application.
              </p>
            </div>

            {loading ? <p>Preparing secure setup...</p> : null}
            {qrCode ? (
              <div className="space-y-4">
                <Image
                  src={qrCode}
                  alt="Authenticator setup QR code"
                  width={192}
                  height={192}
                  unoptimized
                  className="mx-auto h-48 w-48 rounded bg-white p-2"
                />
                {secret ? (
                  <div>
                    <p className="text-sm font-medium">Manual setup secret</p>
                    <code className="mt-2 block break-all rounded bg-muted p-3 text-sm">
                      {secret}
                    </code>
                  </div>
                ) : null}
              </div>
            ) : null}

            {resumedPendingFactor && !secret ? (
              <div className="space-y-2 rounded-md border p-3">
                <h2 className="font-medium">Existing MFA setup detected</h2>
                <p className="text-sm text-muted-foreground">
                  An unfinished administrator authenticator setup already
                  exists.
                </p>
                <p className="text-sm text-muted-foreground">
                  If you still have access to your original authenticator and
                  its setup secret has not been exposed, you can continue
                  verification.
                </p>
                <p className="text-sm text-muted-foreground">
                  If you have lost access or believe the setup secret has been
                  compromised, contact support to securely restart enrollment.
                </p>
                <p className="text-sm text-muted-foreground">
                  Self-service enrollment reset is currently unavailable.
                </p>
              </div>
            ) : null}

            {factorId ? (
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-2">
                  <label htmlFor="mfa-code">Six-digit authenticator code</label>
                  <input
                    id="mfa-code"
                    name="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    value={code}
                    onChange={(event) =>
                      setCode(event.target.value.replace(/\D/g, ""))
                    }
                    className="w-full rounded-md border bg-background px-3 py-2"
                  />
                </div>
                {error ? (
                  <p role="alert" className="text-sm text-destructive">
                    {error}
                  </p>
                ) : null}
                <button
                  type="submit"
                  disabled={submitting || loading || !challengeId}
                  className="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
                >
                  {submitting ? "Verifying..." : "Verify and enable MFA"}
                </button>
                {!challengeId ? (
                  <button
                    type="button"
                    onClick={() => void handleRetryChallenge()}
                    disabled={loading || submitting}
                    className="w-full rounded-md border px-4 py-2 disabled:opacity-50"
                  >
                    Retry challenge
                  </button>
                ) : null}
              </form>
            ) : error ? (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}
