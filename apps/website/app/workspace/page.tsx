import Link from "next/link";
import { redirect } from "next/navigation";
import CustomerSignOut from "../customer/sign-out";
import { resolveWorkspacePageAccess } from "../../lib/workspace-page-access";
import { getSignedInAccountAccess } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function WorkspacePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const access = await resolveWorkspacePageAccess({
    createSupabaseServerClient,
    getSignedInAccountAccess,
  }, error);

  if (access.kind === "unauthenticated") redirect("/login");
  if (access.kind === "email-not-verified") {
    redirect("/verify-email?next=/customer");
  }
  if (access.kind === "redirect") redirect(access.destination);

  const temporaryError = access.kind === "temporary-error";
  const capabilityUnavailable = access.kind === "capability-unavailable";
  const profileMissing = access.kind === "profile-missing";
  const accessDenied =
    access.kind === "no-access" && access.requestedError;

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center px-4 py-12 text-white sm:px-6">
      <Link href="/" className="text-sm font-bold uppercase tracking-[0.2em] text-[#68e992]">
        ERS
      </Link>
      <h1 className="mt-6 font-display text-3xl font-extrabold tracking-tight">
        {temporaryError
          ? "Workspace access temporarily unavailable"
          : capabilityUnavailable
            ? "Workspace access check unavailable"
            : profileMissing
              ? "Customer profile unavailable"
              : accessDenied
                ? "Workspace access unavailable"
                : "No workspace access"}
      </h1>
      <p className="mt-4 text-white/60">
        {temporaryError
          ? "We couldn’t verify your workspace access right now. Please try again in a few moments."
          : capabilityUnavailable
            ? "We couldn’t confirm runner workspace eligibility. Please try again in a few moments."
            : profileMissing
              ? "We couldn’t find an ERS profile for this account. Sign out and try again, or contact ERS support."
              : "This account does not currently have access to a customer or runner workspace. If you believe this is a mistake, contact ERS support."}
      </p>
      <div className="mt-7 flex items-center gap-4">
        <CustomerSignOut />
        <Link href="/" className="text-sm text-[#68e992] hover:text-white">
          Return home
        </Link>
      </div>
    </main>
  );
}
