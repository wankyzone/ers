"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { setAuthToken } from "@/lib/api/auth";
import { request } from "@/lib/api/request";
import { getSupabaseClient } from "@/lib/supabase";
import {
  clearAdminMfaSession,
  completeAdminMfaChallenge,
  createVerifiedTotpChallenge,
  establishAdminMfaPage,
} from "@/lib/admin-mfa-page-flow.mjs";
import {
  acquireMfaFlowScope,
  createEffectInstanceGuard,
} from "@/lib/admin-mfa-lifecycle.mjs";

export default function AdminMfaChallengePage() {
  const router = useRouter();
  const effectGeneration = useRef(0);
  const flowScope = useRef<ReturnType<typeof acquireMfaFlowScope> | null>(null);
  const regenerationInFlight = useRef(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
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

  const startChallenge = useCallback(async (
    isCurrent: () => boolean,
    regenerate = false,
  ) => {
    if (!isCurrent()) return;
    setChallengeId(null);
    setFactorId(null);
    setCode("");
    setLoading(true);
    setError(null);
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
      const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel(
        identity.session.access_token,
      );
      if (!isCurrent()) return;
      if (!assurance.error && assurance.data?.currentLevel === "aal2") {
        router.replace("/dashboard");
        return;
      }

      const scope =
        flowScope.current ??
        acquireMfaFlowScope(
          identity.session.user?.id ?? identity.session.access_token,
        );
      flowScope.current = scope;
      if (regenerate) scope.clearChallenges();
      const result = await createVerifiedTotpChallenge({
        listFactors: () => supabase.auth.mfa.listFactors(),
        challenge: async (id: string) =>
          scope
            .challengeOnce(id, async () => {
              const challengeResult = await supabase.auth.mfa.challenge({
                factorId: id,
              });
              if (challengeResult.error || !challengeResult.data) {
                throw challengeResult.error ?? new Error("Challenge unavailable");
              }
              return challengeResult.data.id;
            })
            .then((id) => ({ data: { id } })),
      });
      if (!isCurrent()) return;
      if (result.kind === "enroll") {
        router.replace("/mfa/enroll");
        return;
      }

      setFactorId(result.factorId);
      setChallengeId(result.challengeId);
    } catch (caught) {
      if (!isCurrent()) return;
      const status =
        typeof caught === "object" &&
        caught !== null &&
        "status" in caught &&
        typeof caught.status === "number"
          ? caught.status
          : null;
      if (status === 401) {
        await redirectExpiredSession(isCurrent);
        return;
      }
      setChallengeId(null);
      setFactorId(null);
      setError(
        "Unable to start the challenge. It may have expired; generate a new challenge and try again.",
      );
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [establishIdentity, redirectExpiredSession, router]);

  useEffect(() => {
    const effect = createEffectInstanceGuard(effectGeneration);
    void startChallenge(effect.isCurrent);
    return () => {
      effect.cancel();
      flowScope.current?.release();
      flowScope.current = null;
    };
  }, [startChallenge]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!factorId || !challengeId) {
      setError(
        "The verification challenge is unavailable. Generate a new one.",
      );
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
      const supabase = getSupabaseClient();
      const result = await completeAdminMfaChallenge({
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
        verifyCode: () =>
          supabase.auth.mfa.verify({
            factorId,
            challengeId,
            code,
          }),
        getAssurance: (accessToken: string) =>
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(accessToken),
        navigate: () => router.replace("/dashboard"),
        isCurrent,
      });

      if (result.kind === "stale") return;
      if (result.kind === "redirect") {
        if (isCurrent()) router.replace(result.route);
        return;
      }
      if (result.kind === "error") {
        if (isCurrent()) setError(result.message);
        return;
      }
      if (result.kind === "invalid-code") {
        if (isCurrent()) {
          flowScope.current?.invalidateChallenge(factorId);
          setChallengeId(null);
          setError(
            "The code was invalid or the challenge expired. Generate a new challenge and try again.",
          );
        }
        return;
      }
      if (result.kind === "verification-error") {
        if (isCurrent()) {
          flowScope.current?.invalidateChallenge(factorId);
          setChallengeId(null);
          setError(
            "Unable to verify the code. Check your connection and try again.",
          );
        }
        return;
      }
      if (result.kind === "assurance-failed") {
        if (isCurrent()) {
          flowScope.current?.invalidateChallenge(factorId);
          setChallengeId(null);
          setError(
            "MFA verification completed, but AAL2 could not be confirmed.",
          );
        }
        return;
      }

      if (isCurrent()) setCode("");
    } catch {
      if (isCurrent()) {
        flowScope.current?.invalidateChallenge(factorId);
        setChallengeId(null);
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
      <section className="w-full max-w-md space-y-6 rounded-lg border bg-card p-6">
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
                Administrator verification
              </h1>
              <p className="mt-2 text-muted-foreground">
                Enter the current code from your authenticator application.
              </p>
            </div>

            {loading ? <p>Preparing verification challenge...</p> : null}

            {challengeId ? (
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
                  disabled={submitting || loading}
                  className="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
                >
                  {submitting ? "Verifying..." : "Verify"}
                </button>
              </form>
            ) : null}

            {!challengeId && error ? (
              <div className="space-y-3">
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
                <button
                  type="button"
                  disabled={loading || submitting}
                  onClick={() => {
                    if (regenerationInFlight.current) return;
                    regenerationInFlight.current = true;
                    const generation = effectGeneration.current;
                    void startChallenge(
                      () => effectGeneration.current === generation,
                      true,
                    ).finally(() => {
                      regenerationInFlight.current = false;
                    });
                  }}
                  className="w-full rounded-md border px-4 py-2 disabled:opacity-50"
                >
                  Generate a new challenge
                </button>
              </div>
            ) : null}
          </>
        )}
      </section>
    </main>
  );
}
