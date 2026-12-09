import Link from "next/link";
import { redirect } from "next/navigation";
import { requireWorkspaceUser } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { getWorkspaceLayoutDecision } from "../../lib/workspace-page-access";
import WorkspaceSwitcher from "../components/workspace-switcher";
import CustomerSignOut from "./sign-out";
import CustomerSectionNavigation from "./section-navigation";

export const dynamic = "force-dynamic";

export default async function CustomerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  const access = await requireWorkspaceUser(supabase, "customer");
  const decision = getWorkspaceLayoutDecision(access, "customer");
  if (decision.kind === "redirect") redirect(decision.destination);
  const { user, capabilities } = decision.access;

  return (
    <div className="min-h-screen bg-[#080d0a] text-white">
      <header className="border-b border-white/10">
        <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/customer" className="font-display text-lg font-bold tracking-tight">
            ERS <span className="text-[#19c963]">CUSTOMER</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <WorkspaceSwitcher
              active="/customer"
              capabilities={capabilities}
            />
            <span className="hidden max-w-48 truncate text-white/55 sm:inline">
              {user.email}
            </span>
            <CustomerSignOut />
          </div>
        </nav>
      </header>
      {decision.access.status === "capability_unavailable" && (
        <p
          role="status"
          className="mx-auto mt-4 max-w-6xl px-4 text-sm text-amber-200 sm:px-6"
        >
          Runner access could not be verified and is temporarily unavailable.
          Your customer workspace remains available; please try again later.
        </p>
      )}
      <CustomerSectionNavigation />
      {children}
    </div>
  );
}
