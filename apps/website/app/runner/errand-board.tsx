"use client";

import { useState } from "react";
import {
  filterRunnerErrands,
  formatNairaAmount,
  type RunnerErrand,
  type RunnerErrandFilter,
  type RunnerErrandStatus,
  type RunnerPreviewState,
} from "../../lib/runner-dashboard-data";

const AREA_OPTIONS: RunnerErrandFilter[] = [
  "all",
  "Lagos Island",
  "Ikeja",
  "Yaba and Surulere",
];

const STATUS_LABELS: Record<RunnerErrandStatus, string> = {
  created: "Available",
  accepted: "Accepted",
  completed: "Completed",
};

const STATUS_STYLES: Record<RunnerErrandStatus, string> = {
  created: "border-amber-300/20 bg-amber-300/10 text-amber-100",
  accepted: "border-sky-300/20 bg-sky-300/10 text-sky-100",
  completed: "border-[#68e992]/20 bg-[#19c963]/10 text-[#a5f2bd]",
};

export default function RunnerErrandBoard({
  state,
}: {
  state: RunnerPreviewState<readonly RunnerErrand[]>;
}) {
  const [area, setArea] = useState<RunnerErrandFilter>("all");
  const [search, setSearch] = useState("");
  const [previewedErrandId, setPreviewedErrandId] = useState<string | null>(
    null,
  );
  const errands =
    state.status === "ready"
      ? filterRunnerErrands(state.data, area, search)
      : [];

  return (
    <section
      aria-labelledby="available-errands-heading"
      className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Sample marketplace
          </p>
          <h2
            id="available-errands-heading"
            className="mt-2 text-xl font-bold text-white"
          >
            Available errands
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-xs font-semibold text-white/65">
            Search errands
            <input
              type="search"
              value={search}
              onChange={(event) => {
                setSearch(event.target.value);
                setPreviewedErrandId(null);
              }}
              placeholder="Title, location or area"
              className="min-h-11 rounded-xl border border-white/15 bg-[#111a15] px-3 text-sm text-white placeholder:text-white/35 focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
            />
          </label>
          <label className="flex flex-col gap-2 text-xs font-semibold text-white/65">
            Service area
            <select
              value={area}
              onChange={(event) =>
                setArea(event.target.value as RunnerErrandFilter)
              }
              className="min-h-11 rounded-xl border border-white/15 bg-[#111a15] px-3 text-sm text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
            >
              {AREA_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option === "all" ? "All areas" : option}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {state.status === "loading" && (
        <div role="status" aria-busy="true" className="mt-6 space-y-3">
          <span className="sr-only">Loading available errands</span>
          {[0, 1, 2].map((item) => (
            <div
              key={item}
              className="h-36 animate-pulse rounded-2xl bg-white/5"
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
              ? "No errands match these filters"
              : "No available errands"}
          </p>
          <p className="mt-2 text-sm text-white/55">
            {state.status === "ready" && state.data.length > 0
              ? "Try another search or service area."
              : "Available sample errands will appear here."}
          </p>
          {state.status === "ready" && state.data.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setArea("all");
                setSearch("");
              }}
              className="mt-4 min-h-10 rounded-full border border-white/15 px-4 text-sm font-semibold text-white hover:border-[#68e992]/50"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {state.status === "ready" && errands.length > 0 && (
        <ul className="mt-6 grid gap-4 xl:grid-cols-2">
          {errands.map((errand) => (
            <li
              key={errand.id}
              className="rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5"
            >
              <article>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="font-semibold text-white">{errand.title}</h3>
                    <span
                      className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[errand.status]}`}
                    >
                      {STATUS_LABELS[errand.status]}
                    </span>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-white">
                      {formatNairaAmount(errand.offeredPriceNgn)}
                    </p>
                    <p className="mt-1 text-[11px] text-white/40">
                      Posted errand amount · sample
                    </p>
                  </div>
                </div>
                <p className="mt-3 text-sm leading-6 text-white/60">
                  {errand.description}
                </p>
                <dl className="mt-4 grid gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-sm sm:grid-cols-2">
                  <div>
                    <dt className="text-xs text-white/40">Pickup</dt>
                    <dd className="mt-1 text-white/75">{errand.pickupLocation}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-white/40">Destination</dt>
                    <dd className="mt-1 text-white/75">{errand.destination}</dd>
                  </div>
                </dl>

                <details className="mt-4 border-t border-white/[0.08] pt-3">
                  <summary className="min-h-10 cursor-pointer text-sm font-semibold text-[#68e992] outline-none focus-visible:ring-2 focus-visible:ring-[#19c963]">
                    View errand details and progress
                  </summary>
                  <ol className="mt-3 space-y-3">
                    {errand.timeline.map((event) => (
                      <li
                        key={event.label}
                        className="flex gap-3"
                        aria-current={
                          event.status === "current" ? "step" : undefined
                        }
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
                        <span>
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
                </details>

                <button
                  type="button"
                  onClick={() => setPreviewedErrandId(errand.id)}
                  className="mt-4 min-h-11 w-full rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
                >
                  Preview acceptance
                </button>
                {previewedErrandId === errand.id && (
                  <p
                    role="status"
                    className="mt-3 rounded-xl border border-[#68e992]/20 bg-[#19c963]/[0.06] px-4 py-3 text-sm text-[#a5f2bd]"
                  >
                    Preview only. No acceptance request was sent and this
                    errand’s status has not changed.
                  </p>
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs leading-5 text-white/40">
        Sample offers show the posted errand amount only. No runner share,
        earnings, or payout calculation is displayed.
      </p>
    </section>
  );
}
