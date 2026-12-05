import Link from "next/link";
import { redirect } from "next/navigation";
import { requireWorkspaceUser } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import WorkspaceSwitcher from "../components/workspace-switcher";
import CustomerSignOut from "./sign-out";
import CustomerSectionNavigation from "./section-navigation";

export const dynamic = "force-dynamic";

export default async function CustomerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const supabase = await createSupabaseServerClient();
  const { user, capabilities } = await requireWorkspaceUser(
    supabase,
    "customer",
  );
  if (!user) {
    if (capabilities.runner) redirect("/runner");
    redirect("/workspace?error=access");
  }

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
      <CustomerSectionNavigation />
      {children}
    </div>
  );
}
