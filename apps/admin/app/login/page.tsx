"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";

import { getSupabaseClient } from "@/lib/supabase";
import { setAuthToken } from "@/lib/api/auth";
import { request } from "@/lib/api/request";
import { getAdminMfaState } from "@/lib/admin-mfa.mjs";
import { submitAdminLogin } from "@/lib/admin-login.mjs";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    await submitAdminLogin({
      authenticate: async () => {
        const supabase = getSupabaseClient();
        const { data, error: signInError } =
          await supabase.auth.signInWithPassword({
            email: email.trim(),
            password,
          });
        if (signInError || !data.session) {
          throw new Error("Sign-in failed");
        }
        return data.session;
      },
      verifyAdminIdentity: () =>
        request<{ success: boolean; data?: { role: string } }>("/api/admin/me"),
      getMfaRoute: async (accessToken: string) => {
        const supabase = getSupabaseClient();
        const { data: factorsData, error: factorsError } =
          await supabase.auth.mfa.listFactors();
        if (factorsError) throw factorsError;

        const assurance =
          await supabase.auth.mfa.getAuthenticatorAssuranceLevel(accessToken);
        if (assurance.error) throw assurance.error;

        return getAdminMfaState(factorsData, assurance.data).route;
      },
      setAuthToken,
      signOut: async () => {
        const { error: signOutError } =
          await getSupabaseClient().auth.signOut();
        if (signOutError) throw signOutError;
      },
      navigate: (route: string) => router.replace(route),
      setError,
      setIsSubmitting,
    });
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <section className="w-full max-w-md space-y-6">
        <div>
          <h1 className="text-2xl font-semibold">ERS Admin</h1>
          <p className="mt-2 text-muted-foreground">
            Sign in to access the administration portal.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="w-full rounded-md border bg-background px-3 py-2"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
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
            disabled={isSubmitting}
            className="w-full rounded-md bg-primary px-4 py-2 text-primary-foreground disabled:opacity-50"
          >
            {isSubmitting ? "Signing in..." : "Sign in"}
          </button>
        </form>
      </section>
    </main>
  );
}
