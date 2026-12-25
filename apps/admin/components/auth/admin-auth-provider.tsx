"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";

import { getSupabaseClient } from "@/lib/supabase";
import { setAuthToken } from "@/lib/api/auth";
import { request } from "@/lib/api/request";
import { getAdminMfaState } from "@/lib/admin-mfa.mjs";
import {
  commitAdminAuthRoute,
  createAdminVerificationGate,
} from "@/lib/admin-auth-verification.mjs";
import { verifyAdminProviderIdentity } from "@/lib/admin-provider-identity.mjs";

interface AdminAuthProviderProps {
  children: ReactNode;
}

export function AdminAuthProvider({ children }: AdminAuthProviderProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    let activeToken: string | null = null;
    let sessionGeneration = 0;
    let authEventVersion = 0;
    let pendingIdentityRedirect: string | null = null;
    const verificationGate = createAdminVerificationGate();

    const updateActiveToken = (token: string | null) => {
      if (activeToken === token) return;

      activeToken = token;
      sessionGeneration += 1;
      verificationGate.reset();
      if (token) pendingIdentityRedirect = null;
    };

    const isCurrentSession = (token: string, generation: number) =>
      mounted &&
      activeToken === token &&
      sessionGeneration === generation;

    async function verifyAdminAndSet(
      token: string | null,
      generation = sessionGeneration,
    ) {
      if (!token || !isCurrentSession(token, generation)) return;

      await verificationGate.run(token, async () => {
        const isCurrent = () => isCurrentSession(token, generation);

        try {
          const identityResult = await verifyAdminProviderIdentity({
            verify: () =>
              request<{
                success: boolean;
                data?: { id: string; email?: string | null; role: string };
              }>("/api/admin/me", {
                method: "GET",
                headers: { Authorization: `Bearer ${token}` },
              }),
            isCurrent,
            setAuthToken,
            sessionToken: token,
            signOut: (sessionToken: string) =>
              getSupabaseClient().auth.admin.signOut(sessionToken, "local"),
            onFailure: (redirectTo: string) => {
              pendingIdentityRedirect = redirectTo;
            },
          });

          if ("stale" in identityResult || !isCurrent()) return false;
          if ("redirectTo" in identityResult) {
            pendingIdentityRedirect = null;
            setIsLoading(false);
            router.replace(identityResult.redirectTo);
            return false;
          }

          const { data: factorsData, error: factorsError } =
            await getSupabaseClient().auth.mfa.listFactors();
          if (factorsError) throw factorsError;
          if (!isCurrent()) return false;

          const assurance =
            await getSupabaseClient().auth.mfa.getAuthenticatorAssuranceLevel(
              token,
            );
          if (assurance.error) throw assurance.error;
          if (!isCurrent()) return false;

          const state = getAdminMfaState(factorsData, assurance.data);
          return commitAdminAuthRoute({
            route: state.route,
            isCurrent,
            setIsLoading,
            navigate: (route: string) => router.replace(route),
          });
        } catch (error: unknown) {
          if (!isCurrent()) return false;

          const statusCandidate =
            typeof error === "object" && error !== null
              ? ((error as Record<string, unknown>).status ??
                (error as Record<string, unknown>).statusCode)
              : null;
          const status =
            typeof statusCandidate === "number" ? statusCandidate : null;

          setAuthToken(null);
          setIsLoading(false);
          if (status === 403) {
            router.replace("/unauthorized");
          } else {
            router.replace("/login");
          }
          return false;
        }
      });
    }

    async function syncSession(supabase: ReturnType<typeof getSupabaseClient>) {
      const versionAtStart = authEventVersion;
      try {
        const {
          data: { session },
          error,
        } = await supabase.auth.getSession();

        if (!mounted || versionAtStart !== authEventVersion) return;
        if (error) throw error;

        if (!session) {
          updateActiveToken(null);
          setAuthToken(null);
          setIsLoading(false);
          const redirectTo = pendingIdentityRedirect ?? "/login";
          pendingIdentityRedirect = null;
          router.replace(redirectTo);
          return;
        }

        updateActiveToken(session.access_token);
        setAuthToken(session.access_token);
        await verifyAdminAndSet(session.access_token, sessionGeneration);
      } catch {
        if (!mounted || versionAtStart !== authEventVersion) return;
        updateActiveToken(null);
        setAuthToken(null);
        setIsLoading(false);
        router.replace("/login");
      }
    }

    let supabase: ReturnType<typeof getSupabaseClient>;
    try {
      supabase = getSupabaseClient();
    } catch {
      void Promise.resolve().then(() => {
        if (!mounted) return;
        setAuthToken(null);
        setIsLoading(false);
        router.replace("/login");
      });
      return () => {
        mounted = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      authEventVersion += 1;
      updateActiveToken(session?.access_token ?? null);

      if (!mounted) return;
      if (!session) {
        setAuthToken(null);
        setIsLoading(false);
        const redirectTo = pendingIdentityRedirect ?? "/login";
        pendingIdentityRedirect = null;
        router.replace(redirectTo);
        return;
      }

      setAuthToken(session.access_token);
      void verifyAdminAndSet(session.access_token, sessionGeneration);
    });

    void syncSession(supabase);

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, [router]);

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <p>Checking authentication...</p>
      </main>
    );
  }

  return children;
}
