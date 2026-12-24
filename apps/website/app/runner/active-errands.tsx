"use client";

import { useState } from "react";
import {
  getRunnerActionPreviewMessage,
  type RunnerErrand,
  type RunnerPreviewAction,
  type RunnerPreviewState,
} from "../../lib/runner-dashboard-data";

export default function ActiveErrands({
  state,
}: {
  state: RunnerPreviewState<readonly RunnerErrand[]>;
}) {
  const [preview, setPreview] = useState<{
    errandId: string;
    action: RunnerPreviewAction;
  } | null>(null);

  return (
    <section
      aria-labelledby="active-errands-heading"
      className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
          Sample active work
        </p>
        <h2 id="active-errands-heading" className="mt-2 text-xl font-bold">
          Accepted errands
        </h2>
      </div>

      {state.status === "loading" && (
        <div role="status" aria-busy="true" className="mt-6 space-y-3">
          <span className="sr-only">Loading active errands</span>
          {[0, 1].map((item) => (
            <div
              key={item}
              className="h-52 animate-pulse rounded-2xl bg-white/5"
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
        (state.status === "ready" && state.data.length === 0)) && (
        <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-6 text-center">
          <p className="font-semibold text-white">No active errands</p>
          <p className="mt-2 text-sm text-white/55">
            Accepted sample errands will appear here.
          </p>
        </div>
      )}

      {state.status === "ready" && state.data.length > 0 && (
        <ul className="mt-6 space-y-4">
          {state.data.map((errand) => (
            <li
              key={errand.id}
              className="rounded-2xl border border-white/10 bg-black/10 p-4 sm:p-5"
            >
              <article>
                <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
                  <div>
                    <span className="inline-flex rounded-full border border-sky-300/20 bg-sky-300/10 px-2.5 py-1 text-[11px] font-semibold text-sky-100">
                      Accepted · sample
                    </span>
                    <h3 className="mt-2 font-semibold text-white">
                      {errand.title}
                    </h3>
                    <p className="mt-1 text-xs text-white/40">{errand.id}</p>
                  </div>
                  <p className="text-sm text-white/55">{errand.serviceArea}</p>
                </div>

                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/[0.08] p-3">
                    <dt className="text-xs text-white/40">Pickup</dt>
                    <dd className="mt-1 text-sm text-white/75">
                      {errand.pickupLocation}
                    </dd>
                  </div>
                  <div className="rounded-xl border border-white/[0.08] p-3">
                    <dt className="text-xs text-white/40">Delivery</dt>
                    <dd className="mt-1 text-sm text-white/75">
                      {errand.destination}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5">
                  <h4 className="text-xs font-bold uppercase tracking-[0.14em] text-white/45">
                    Errand progress · sample
                  </h4>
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
                </div>

                <div className="mt-5 grid gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() =>
                      setPreview({ errandId: errand.id, action: "pickup" })
                    }
                    className="min-h-11 rounded-full border border-[#68e992]/35 px-4 text-sm font-semibold text-[#a5f2bd] transition hover:bg-[#19c963]/10"
                  >
                    Preview pickup confirmation
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setPreview({ errandId: errand.id, action: "complete" })
                    }
                    className="min-h-11 rounded-full border border-[#68e992]/35 px-4 text-sm font-semibold text-[#a5f2bd] transition hover:bg-[#19c963]/10"
                  >
                    Preview delivery completion
                  </button>
                </div>
                {preview?.errandId === errand.id && (
                  <p
                    role="status"
                    className="mt-3 rounded-xl border border-[#68e992]/20 bg-[#19c963]/[0.06] px-4 py-3 text-sm text-[#a5f2bd]"
                  >
                    {getRunnerActionPreviewMessage(preview.action)}
                  </p>
                )}
              </article>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs leading-5 text-white/40">
        Preview controls do not contact the runner API, update errand status,
        or start location tracking.
      </p>
    </section>
  );
}
