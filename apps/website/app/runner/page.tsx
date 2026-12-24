import Link from "next/link";
import {
  RUNNER_ACTIVE_ERRANDS_FIXTURE,
  RUNNER_COMPLETED_ERRANDS_FIXTURE,
  RUNNER_EARNINGS_OVERVIEW_FIXTURE,
  RUNNER_PERFORMANCE_FIXTURE,
  RUNNER_WALLET_FIXTURE,
  formatNairaAmount,
} from "../../lib/runner-dashboard-data";
import { requireWorkspaceUser } from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";
import RunnerPreviewNotice from "./preview-notice";

export const dynamic = "force-dynamic";

export default async function RunnerWorkspacePage() {
  const supabase = await createSupabaseServerClient();
  const { profile } = await requireWorkspaceUser(supabase, "runner");
  const firstName = profile?.full_name?.trim().split(/\s+/)[0];

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <section
        aria-labelledby="runner-dashboard-heading"
        className="overflow-hidden rounded-3xl border border-white/10 bg-[radial-gradient(ellipse_at_top_right,rgba(25,201,99,0.12),transparent_48%),#111a15] p-6 sm:p-9"
      >
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[#68e992]">
          Runner workspace
        </p>
        <h1
          id="runner-dashboard-heading"
          className="mt-3 font-display text-3xl font-extrabold tracking-tight sm:text-5xl"
        >
          Welcome{firstName ? `, ${firstName}` : " back"}
        </h1>
        <p className="mt-4 max-w-2xl text-sm leading-6 text-white/60 sm:text-base">
          Keep an eye on active work, explore the errand board, and review your
          activity.
        </p>
        <Link
          href="/runner/errands"
          className="mt-6 inline-flex min-h-11 items-center justify-center rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
        >
          Browse available errands
        </Link>
      </section>

      <div className="mt-6">
        <RunnerPreviewNotice>
          All runner activity and financial figures on this dashboard are
          sample data, not live account records.
        </RunnerPreviewNotice>
      </div>

      <section aria-label="Runner performance overview" className="mt-6">
        <h2 className="mb-3 text-sm font-bold text-white">
          Performance and activity · sample
        </h2>
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <DashboardMetric
            label="Active errands"
            value={RUNNER_ACTIVE_ERRANDS_FIXTURE.length}
          />
          <DashboardMetric
            label="Completed errands"
            value={RUNNER_COMPLETED_ERRANDS_FIXTURE.length}
          />
          <DashboardMetric
            label="Sample customer rating"
            value={RUNNER_PERFORMANCE_FIXTURE.ratingLabel}
          />
          <DashboardMetric
            label="Sample on-time activity"
            value={RUNNER_PERFORMANCE_FIXTURE.onTimeLabel}
          />
        </dl>
        <p className="mt-3 text-xs text-white/40">
          {RUNNER_PERFORMANCE_FIXTURE.note}
        </p>
      </section>

      <div className="mt-7 grid gap-6 lg:grid-cols-2">
        <section
          aria-labelledby="runner-earnings-heading"
          className="rounded-3xl border border-[#19c963]/20 bg-gradient-to-br from-[#11271a] via-[#111a15] to-[#111a15] p-6 sm:p-8"
        >
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Earnings summary · sample
          </p>
          <h2 id="runner-earnings-heading" className="mt-2 text-xl font-bold">
            Illustrative earnings
          </h2>
          <p className="mt-5 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {formatNairaAmount(RUNNER_EARNINGS_OVERVIEW_FIXTURE.sampleAmountNgn)}
          </p>
          <p className="mt-1 text-sm text-white/55">
            {RUNNER_EARNINGS_OVERVIEW_FIXTURE.periodLabel}
          </p>
          <p className="mt-4 text-xs leading-5 text-white/45">
            {RUNNER_EARNINGS_OVERVIEW_FIXTURE.note}
          </p>
          <Link
            href="/runner/earnings"
            className="mt-5 inline-flex min-h-10 items-center text-sm font-semibold text-[#68e992] hover:text-white"
          >
            View earnings and transactions
          </Link>
        </section>

        <section
          aria-labelledby="runner-active-summary-heading"
          className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
                Active errands · sample
              </p>
              <h2
                id="runner-active-summary-heading"
                className="mt-2 text-xl font-bold"
              >
                Your current work
              </h2>
            </div>
            <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/60">
              {RUNNER_ACTIVE_ERRANDS_FIXTURE.length} active
            </span>
          </div>
          {RUNNER_ACTIVE_ERRANDS_FIXTURE[0] ? (
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/10 p-4">
              <p className="font-semibold text-white">
                {RUNNER_ACTIVE_ERRANDS_FIXTURE[0].title}
              </p>
              <p className="mt-2 text-sm text-white/55">
                {RUNNER_ACTIVE_ERRANDS_FIXTURE[0].pickupLocation}
                <span className="px-2 text-white/30" aria-hidden="true">
                  →
                </span>
                {RUNNER_ACTIVE_ERRANDS_FIXTURE[0].destination}
              </p>
              <p className="mt-2 text-xs text-white/40">
                {RUNNER_ACTIVE_ERRANDS_FIXTURE[0].id} · Preview only
              </p>
            </div>
          ) : (
            <p className="mt-5 text-sm text-white/55">No active sample errands.</p>
          )}
          <Link
            href="/runner/active"
            className="mt-4 inline-flex min-h-10 items-center text-sm font-semibold text-[#68e992] hover:text-white"
          >
            Open active errands
          </Link>
        </section>
      </div>

      <section
        aria-labelledby="runner-completed-heading"
        className="mt-7 rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Completed errands · sample
            </p>
            <h2 id="runner-completed-heading" className="mt-2 text-xl font-bold">
              Recent completions
            </h2>
          </div>
          <span className="text-xs text-white/40">
            {RUNNER_COMPLETED_ERRANDS_FIXTURE.length} sample records
          </span>
        </div>
        <ul className="mt-5 divide-y divide-white/[0.08]">
          {RUNNER_COMPLETED_ERRANDS_FIXTURE.map((errand) => (
            <li
              key={errand.id}
              className="flex flex-col gap-2 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="font-semibold text-white">{errand.title}</p>
                <p className="mt-1 text-xs text-white/45">
                  {errand.pickupLocation} to {errand.destination}
                </p>
              </div>
              <span className="text-xs text-[#a5f2bd]">Completed · sample</span>
            </li>
          ))}
        </ul>
      </section>

      <section
        aria-labelledby="runner-wallet-summary-heading"
        className="mt-7 rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
      >
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Wallet preview
            </p>
            <h2 id="runner-wallet-summary-heading" className="mt-2 text-xl font-bold">
              Sample wallet balance
            </h2>
            <p className="mt-2 text-sm text-white/50">
              {RUNNER_WALLET_FIXTURE.note}
            </p>
          </div>
          <p className="text-2xl font-extrabold text-white">
            {formatNairaAmount(RUNNER_WALLET_FIXTURE.sampleBalanceNgn)}
          </p>
        </div>
      </section>
    </main>
  );
}

function DashboardMetric({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-[#111a15] p-4">
      <dt className="text-xs text-white/50">{label}</dt>
      <dd className="mt-2 text-2xl font-bold text-white">{value}</dd>
    </div>
  );
}
