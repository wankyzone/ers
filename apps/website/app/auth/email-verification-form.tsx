"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  getVerificationResendMessage,
  getVerificationResendState,
  getSafeAuthRedirectPath,
  PENDING_VERIFICATION_EMAIL_KEY,
  resendCustomerVerification,
} from "../../lib/customer-auth";
import { validatePasswordRecovery } from "../../lib/customer-auth-validation";
import { isEmailVerified } from "../../lib/customer-profile";
import { getSupabaseBrowserClient } from "../../lib/supabase/browser";

const fieldClass =
  "mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-[#111a15] px-4 py-3 text-base text-white placeholder:text-white/35 focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30 disabled:opacity-60";

function readPendingEmail() {
  try {
    const email = window.sessionStorage.getItem(PENDING_VERIFICATION_EMAIL_KEY);
    window.sessionStorage.removeItem(PENDING_VERIFICATION_EMAIL_KEY);
    return email ?? "";
  } catch {
    return "";
  }
}

export default function EmailVerificationForm({
  nextPath,
}: {
  nextPath?: string;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [authenticatedEmail, setAuthenticatedEmail] = useState<string | null>(
    null,
  );
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const requestedPath = nextPath
    ? getSafeAuthRedirectPath(nextPath)
    : undefined;

  useEffect(() => {
    let active = true;
    void (async () => {
      const savedEmail = readPendingEmail();
      const supabase = getSupabaseBrowserClient();
      if (!supabase) {
        if (active) setEmail(savedEmail);
        return;
      }

      try {
        const { data } = await supabase.auth.getUser();
        if (!active) return;
        if (data.user?.email) {
          if (isEmailVerified(data.user)) {
            router.replace(requestedPath ?? "/workspace");
            return;
          }
          setAuthenticatedEmail(data.user.email);
          setEmail(data.user.email);
        } else {
          setEmail(savedEmail);
        }
      } catch {
        if (active) setEmail(savedEmail);
      }
    })();

    return () => {
      active = false;
    };
  }, [router, requestedPath]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setMessage("");

    const normalizedEmail = email.trim().toLowerCase();
    const validationError = validatePasswordRecovery(normalizedEmail);
    if (!authenticatedEmail && validationError) {
      setError(validationError);
      return;
    }

    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      setError("Verification email is temporarily unavailable. Please try again later.");
      return;
    }

    setLoading(true);
    try {
      const { data } = await supabase.auth.getUser();
      let recipientEmail = normalizedEmail;
      if (data.user?.email) {
        if (isEmailVerified(data.user)) {
          setMessage("This email is already verified. Return to sign in to continue.");
          return;
        }
        recipientEmail = data.user.email;
        setAuthenticatedEmail(recipientEmail);
        setEmail(recipientEmail);
      }

      const { error: resendError } = await resendCustomerVerification(
        supabase.auth,
        recipientEmail,
        `${window.location.origin}/auth/callback${
          requestedPath
            ? `?next=${encodeURIComponent(requestedPath)}`
            : ""
        }`,
      );
      const resendState = getVerificationResendState(resendError);
      const resendMessage = getVerificationResendMessage(resendState);
      setMessage(resendMessage);
    } catch {
      setError(
        "We couldn't complete that request. If this address is eligible, try again later.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <div>
        <label htmlFor="verification-email" className="text-sm font-semibold text-white/85">
          Email
        </label>
        <input
          id="verification-email"
          name="email"
          type="email"
          autoComplete="email"
          autoCapitalize="none"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          className={fieldClass}
          disabled={loading || authenticatedEmail !== null}
          aria-describedby="verification-email-hint"
        />
        <p id="verification-email-hint" className="mt-2 text-xs text-white/45">
          {authenticatedEmail
            ? "Using the email on your signed-in account."
            : "Enter or correct the email address you used to register."}
        </p>
      </div>

      {error && (
        <p
          role="alert"
          className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </p>
      )}
      {message && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[#19c963]/25 bg-[#19c963]/10 px-4 py-3 text-sm text-[#a5f2bd]"
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={loading || !email.trim()}
        aria-busy={loading}
        className="flex min-h-12 w-full items-center justify-center rounded-full bg-[#19c963] px-6 py-3 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d] disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? "Please wait…" : "Resend verification email"}
      </button>
    </form>
  );
}
