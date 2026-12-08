import Link from "next/link";
import { redirect } from "next/navigation";
import WorkspaceSwitcher from "../components/workspace-switcher";
import { requireWorkspaceUser } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import { getWorkspaceLayoutDecision } from "../../lib/workspace-page-access";
import CustomerSignOut from "../customer/sign-out";
import RunnerSectionNavigation from "./section-navigation";

export const dynamic = "force-dynamic";

export default async function RunnerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  const access = await requireWorkspaceUser(supabase, "runner");
  const decision = getWorkspaceLayoutDecision(access, "runner");
  if (decision.kind === "redirect") redirect(decision.destination);
  const { user, capabilities } = decision.access;

  return (
    <div className="min-h-screen bg-[#080d0a] text-white">
      <header className="border-b border-white/10">
        <nav className="mx-auto flex min-h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/runner" className="font-display text-lg font-bold tracking-tight">
            ERS <span className="text-[#19c963]">RUNNER</span>
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <WorkspaceSwitcher active="/runner" capabilities={capabilities} />
            <span className="hidden max-w-48 truncate text-white/55 sm:inline">
              {user.email}
            </span>
            <CustomerSignOut />
          </div>
        </nav>
      </header>
      <RunnerSectionNavigation />
      {children}
    </div>
  );
}
