import {
  ArrowDownRight,
  ArrowRight,
  ClipboardList,
  Plus,
  Settings,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { requireCustomerUser } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import {
  CUSTOMER_DASHBOARD_SAMPLE_NOTICE,
  CUSTOMER_WALLET_SUMMARY_FIXTURE,
  RECENT_CUSTOMER_ERRANDS_FIXTURE,
  type CustomerDashboardState,
  type CustomerWalletSummary,
  type RecentCustomerErrand,
} from "../../lib/customer-dashboard-data";
import ErrandActivityOverview from "./errand-activity-overview";
import RecentErrands from "./recent-errands";
import WalletSummary from "./wallet-summary";

export default async function CustomerDashboardPage() {
  const supabase = await createSupabaseServerClient();
  const { profile } = await requireCustomerUser(supabase);
  const walletState: CustomerDashboardState<CustomerWalletSummary> = {
    status: "ready",
    data: CUSTOMER_WALLET_SUMMARY_FIXTURE,
  };
  const recentErrandsState: CustomerDashboardState<
    readonly RecentCustomerErrand[]
  > = {
    status: "ready",
    data: RECENT_CUSTOMER_ERRANDS_FIXTURE,
  };

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <section
        aria-labelledby="dashboard-heading"
        className="overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(ellipse_at_top_right,rgba(25,201,99,0.12),transparent_48%),#111a15] p-6 sm:p-9"
      >
        <div className="flex flex-col justify-between gap-7 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#68e992]">
              Customer workspace
            </p>
            <h1
              id="dashboard-heading"
              className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-5xl"
            >
              Welcome back{profile?.full_name ? `, ${profile.full_name}` : ""}
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-6 text-white/60 sm:text-base">
              A clearer view of your errands, with the next step always close at hand.
            </p>
          </div>
          <div className="flex items-start gap-3 rounded-2xl border border-[#68e992]/15 bg-[#19c963]/[0.06] p-4 lg:max-w-xs">
            <span
              className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#19c963]/15 text-[#68e992]"
              aria-hidden="true"
            >
              <ArrowDownRight size={18} />
            </span>
            <div>
              <p className="text-sm font-semibold text-white">Workspace preview</p>
              <p className="mt-1 text-xs leading-5 text-white/55">
                {CUSTOMER_DASHBOARD_SAMPLE_NOTICE}
              </p>
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-wrap gap-3">
          <Link
            href="/customer/errands#new-errand"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
          >
            <Plus size={17} aria-hidden="true" />
            Create an errand
          </Link>
          <Link
            href="/customer/errands"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-white/15 px-5 text-sm font-semibold text-white/80 transition hover:border-[#68e992]/50 hover:text-white"
          >
            View recent errands
            <ArrowRight size={16} aria-hidden="true" />
          </Link>
        </div>
      </section>

      <ErrandActivityOverview errands={RECENT_CUSTOMER_ERRANDS_FIXTURE} />

      <div className="mt-7 grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <WalletSummary state={walletState} />
        <section
          aria-labelledby="quick-actions-heading"
          className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
        >
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Make it happen
          </p>
          <h2 id="quick-actions-heading" className="mt-2 text-xl font-bold">
            Quick actions
          </h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
            <QuickAction
              href="/customer/errands#new-errand"
              icon={Plus}
              title="Create an errand"
              description="Tell us what you need taken care of."
            />
            <QuickAction
              href="/customer/errands"
              icon={ClipboardList}
              title="Check recent errands"
              description="See a snapshot of your latest activity."
            />
            <QuickAction
              href="/customer/profile"
              icon={Settings}
              title="Update your profile"
              description="Keep your customer details up to date."
            />
          </div>
        </section>
      </div>

      <div className="mt-7">
        <RecentErrands state={recentErrandsState} />
      </div>
    </main>
  );
}

function QuickAction({
  href,
  icon: Icon,
  title,
  description,
}: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link
      href={href}
      className="group flex min-h-20 items-center gap-3 rounded-2xl border border-white/10 bg-black/10 p-4 transition hover:border-[#19c963]/30 hover:bg-[#19c963]/[0.04]"
    >
      <span
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/5 text-[#68e992] transition group-hover:bg-[#19c963]/15"
        aria-hidden="true"
      >
        <Icon size={18} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-white">{title}</span>
        <span className="mt-1 block text-xs leading-5 text-white/45">
          {description}
        </span>
      </span>
      <ArrowRight
        size={16}
        className="ml-auto shrink-0 text-white/30 transition group-hover:translate-x-0.5 group-hover:text-[#68e992]"
        aria-hidden="true"
      />
    </Link>
  );
}
