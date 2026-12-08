"use client";

import Link from "next/link";
import { useState } from "react";
import {
  filterCustomerErrands,
  formatNairaAmount,
  type CustomerDashboardState,
  type CustomerErrandFilter,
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

const FILTER_OPTIONS: Array<{ value: CustomerErrandFilter; label: string }> = [
  { value: "all", label: "All errands" },
  { value: "finding_runner", label: "Finding a runner" },
  { value: "in_progress", label: "In progress" },
  { value: "completed", label: "Completed" },
];

export default function ErrandActivityList({
  state,
}: {
  state: CustomerDashboardState<readonly RecentCustomerErrand[]>;
}) {
  const [filter, setFilter] = useState<CustomerErrandFilter>("all");
  const errands =
    state.status === "ready" ? filterCustomerErrands(state.data, filter) : [];

  return (
    <section
      aria-labelledby="errand-history-heading"
      className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Sample errand history
          </p>
          <h2 id="errand-history-heading" className="mt-2 text-xl font-bold">
            Errands and tracking
          </h2>
        </div>
        <label className="flex flex-col gap-2 text-xs font-semibold text-white/65 sm:min-w-48">
          Filter by status
          <select
            value={filter}
            onChange={(event) =>
              setFilter(event.target.value as CustomerErrandFilter)
            }
            className="min-h-11 rounded-xl border border-white/15 bg-[#111a15] px-3 text-sm text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
          >
            {FILTER_OPTIONS.map(({ value, label }) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {state.status === "loading" && (
        <div role="status" aria-busy="true" className="mt-6 space-y-3">
          <span className="sr-only">Loading errands</span>
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-28 animate-pulse rounded-2xl bg-white/5"
            />
          ))}
        </div>
      )}

      {state.status === "error" && (
        <p
          role="alert"
          className="mt-6 rounded-2xl border border-red-300/20 bg-red-300/5 p-4 text-sm text-red-100"
        >
          {state.message}
        </p>
      )}

      {(state.status === "empty" ||
        (state.status === "ready" && errands.length === 0)) && (
        <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-6 text-center">
          <p className="font-semibold text-white">
            {state.status === "ready" && state.data.length > 0
              ? "No errands match this filter"
              : "No errands yet"}
          </p>
          <p className="mt-2 text-sm text-white/55">
            {state.status === "ready" && state.data.length > 0
              ? "Choose another status to see more sample activity."
              : "Your errands will show up here once you create one."}
          </p>
          {state.status === "ready" && state.data.length > 0 ? (
            <button
              type="button"
              onClick={() => setFilter("all")}
              className="mt-4 inline-flex min-h-10 items-center rounded-full border border-white/15 px-4 text-sm font-semibold text-white hover:border-[#68e992]/50"
            >
              Clear filter
            </button>
          ) : (
            <Link
              href="/customer/errands#new-errand"
              className="mt-4 inline-flex min-h-10 items-center rounded-full bg-[#19c963] px-4 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
            >
              Create an errand
            </Link>
          )}
        </div>
      )}

      {state.status === "ready" && errands.length > 0 && (
        <ul className="mt-6 space-y-4">
          {errands.map((errand) => (
            <ErrandCard key={errand.id} errand={errand} />
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs leading-5 text-white/40">
        Preview data only. Errand details and tracking updates are not live.
      </p>
    </section>
  );
}

function ErrandCard({ errand }: { errand: RecentCustomerErrand }) {
  return (
    <li className="rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5">
      <article>
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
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
        </div>

        <details className="group mt-4 border-t border-white/[0.08] pt-3">
          <summary className="min-h-10 cursor-pointer text-sm font-semibold text-[#68e992] outline-none focus-visible:ring-2 focus-visible:ring-[#19c963]">
            View errand details and tracking
          </summary>
          <div className="mt-3 grid gap-5 md:grid-cols-[0.85fr_1.15fr]">
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">
                Details
              </h4>
              <p className="mt-2 text-sm leading-6 text-white/70">
                {errand.description}
              </p>
              <p className="mt-3 text-xs text-white/45">
                {errand.pickupLocation} to {errand.deliveryLocation}
              </p>
            </div>
            <div>
              <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">
                Tracking timeline · sample
              </h4>
              <ol className="mt-3 space-y-3">
                {errand.timeline.map((event) => (
                  <li
                    key={event.label}
                    className="flex gap-3"
                    aria-current={event.status === "current" ? "step" : undefined}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                        event.status === "complete"
                          ? "bg-[#19c963]"
                          : event.status === "current"
                            ? "bg-sky-300"
                            : "bg-white/20"
                      }`}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm text-white/80">
                        {event.label}
                      </span>
                      <span className="mt-0.5 block text-xs text-white/40">
                        {event.dateLabel}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </details>
      </article>
    </li>
  );
}
