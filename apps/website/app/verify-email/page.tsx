import Link from "next/link";
import CustomerSignOut from "../customer/sign-out";
import EmailVerificationForm from "../auth/email-verification-form";
import { isEmailVerified } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { getSafeAuthRedirectPath } from "../../lib/customer-auth";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    next?: string;
    verified?: string;
  }>;
}) {
  const params = await searchParams;
  let verified = false;
  let verificationCheckFailed = false;
  if (params.verified === "1") {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase.auth.getUser();
      verified = !error && isEmailVerified(data.user);
      verificationCheckFailed = Boolean(error);
    } catch {
      verificationCheckFailed = true;
    }
  }
  const invalidLink = params.error === "link";
  const requestedPath = params.next
    ? getSafeAuthRedirectPath(params.next)
    : undefined;
  const continueTo =
    requestedPath === "/customer" ||
    requestedPath === "/runner" ||
    requestedPath === "/runner/apply"
      ? requestedPath
      : "/workspace";

  return (
    <main className="min-h-screen bg-[#080d0a] px-4 py-12 text-white sm:px-6 sm:py-20">
      <div className="mx-auto max-w-lg">
        <Link
          href="/"
          className="text-sm font-bold uppercase tracking-[0.2em] text-[#68e992]"
        >
          ERS
        </Link>
        <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
          {verified
            ? "Email verified"
            : verificationCheckFailed
              ? "Verification status unavailable"
            : invalidLink
              ? "Verification link unavailable"
              : "Check your email"}
        </h1>
        <p className="mb-8 mt-4 text-white/60">
          {verified
            ? "Your email is verified. Continue to your ERS workspace."
            : verificationCheckFailed
              ? "We couldn't confirm your verification status. Sign in or request another link."
            : invalidLink
              ? "That verification link is invalid or expired. Request a new link below."
              : "We sent a verification link if this address can be registered. Check your inbox and spam folder, then open the link to continue."}
        </p>

        {verified ? (
          <div className="space-y-6">
            <Link
              href={continueTo}
              className="flex min-h-12 w-full items-center justify-center rounded-full bg-[#19c963] px-6 py-3 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
            >
              Continue to ERS
            </Link>
            <div className="flex items-center justify-between gap-4 text-sm text-white/55">
              <CustomerSignOut redirectTo="/login" />
              <Link href="/login" className="text-[#68e992] hover:text-white">
                Return to sign in
              </Link>
            </div>
          </div>
        ) : (
          <>
            <EmailVerificationForm nextPath={requestedPath} />
            <div className="mt-6 flex items-center justify-between gap-4 text-sm text-white/55">
              <CustomerSignOut redirectTo="/login" />
              <Link href="/login" className="text-[#68e992] hover:text-white">
                Return to sign in
              </Link>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
