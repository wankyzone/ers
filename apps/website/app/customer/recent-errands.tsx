import Link from "next/link";
import {
  formatNairaAmount,
  type CustomerDashboardState,
  type CustomerErrandStatus,
  type RecentCustomerErrand,
} from "../../lib/customer-dashboard-data";

const STATUS_STYLES: Record<CustomerErrandStatus, string> = {
  finding_runner: "border-amber-300/20 bg-amber-300/10 text-amber-100",
  in_progress: "border-sky-300/20 bg-sky-300/10 text-sky-100",
  completed: "border-[#68e992]/20 bg-[#19c963]/10 text-[#a5f2bd]",
};

const STATUS_LABELS: Record<CustomerErrandStatus, string> = {
  finding_runner: "Finding a runner",
  in_progress: "In progress",
  completed: "Completed",
};

export default function RecentErrands({
  state,
}: {
  state: CustomerDashboardState<readonly RecentCustomerErrand[]>;
}) {
  return (
    <section
      aria-labelledby="recent-errands-heading"
      className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            My errands
          </p>
          <h2
            id="recent-errands-heading"
            className="mt-2 text-xl font-bold text-white"
          >
            Recent activity
          </h2>
        </div>
        <span className="text-xs font-medium text-white/40">Sample errands</span>
      </div>

      {state.status === "loading" && (
        <div role="status" aria-busy="true" className="mt-6 space-y-3">
          <span className="sr-only">Loading recent errands</span>
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-24 animate-pulse rounded-2xl bg-white/5"
            />
          ))}
        </div>
      )}

      {state.status === "empty" && (
        <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-6 text-center">
          <p className="font-semibold text-white">No errands yet</p>
          <p className="mt-2 text-sm text-white/55">
            Your errands will show up here once you create one.
          </p>
          <Link
            href="/customer/errands#new-errand"
            className="mt-4 inline-flex min-h-10 items-center rounded-full bg-[#19c963] px-4 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
          >
            Create an errand
          </Link>
        </div>
      )}

      {state.status === "error" && (
        <p role="alert" className="mt-6 rounded-2xl border border-red-300/20 bg-red-300/5 p-4 text-sm text-red-100">
          {state.message}
        </p>
      )}

      {state.status === "ready" && (
        state.data.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-6 text-center">
            <p className="font-semibold text-white">No errands yet</p>
            <p className="mt-2 text-sm text-white/55">
              Your errands will show up here once you create one.
            </p>
            <Link
              href="/customer/errands#new-errand"
              className="mt-4 inline-flex min-h-10 items-center rounded-full bg-[#19c963] px-4 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
            >
              Create an errand
            </Link>
          </div>
        ) : (
          <ul className="mt-6 divide-y divide-white/[0.08]">
            {state.data.map((errand) => (
              <li key={errand.id} className="py-5 first:pt-0 last:pb-0">
                <article className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-white">{errand.title}</h3>
                      <span
                        className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[errand.status]}`}
                      >
                        {STATUS_LABELS[errand.status]}
                      </span>
                    </div>
                    <p className="mt-2 text-sm text-white/55">
                      {errand.pickupLocation}
                      <span className="px-2 text-white/30" aria-hidden="true">
                        →
                      </span>
                      {errand.deliveryLocation}
                    </p>
                    <p className="mt-1 text-xs text-white/35">
                      {errand.id} · {errand.createdAtLabel}
                    </p>
                  </div>
                  <p className="shrink-0 text-sm font-bold text-white/85">
                    {formatNairaAmount(errand.amountNgn)}
                    <span className="ml-1 text-xs font-normal text-white/40">
                      sample
                    </span>
                  </p>
                </article>
              </li>
            ))}
          </ul>
        )
      )}
    </section>
  );
}
