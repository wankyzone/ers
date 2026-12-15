"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import {
  RUNNER_APPLICATION_STATUS_EXAMPLES,
  validateRunnerApplicationDraft,
  type RunnerApplicationDraft,
} from "../../lib/customer-dashboard-data";

const fieldClass =
  "mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-[#111a15] px-4 py-3 text-base text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30";

export default function RunnerApplicationPreview({
  initialName,
  hasRunnerAccess,
}: {
  initialName: string;
  hasRunnerAccess: boolean;
}) {
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<RunnerApplicationDraft>({
    fullName: initialName,
    phone: "",
    serviceArea: "",
  });
  const [error, setError] = useState("");
  const [previewReady, setPreviewReady] = useState(false);

  const previewDraft = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setPreviewReady(false);
    const validationError = validateRunnerApplicationDraft(draft);
    if (validationError) {
      setError(validationError);
      return;
    }
    setPreviewReady(true);
  };

  const updateDraft = (field: keyof RunnerApplicationDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setPreviewReady(false);
    setError("");
  };

  return (
    <section
      aria-labelledby="runner-application-heading"
      className="mt-6 max-w-3xl rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Runner pathway
      </p>
      <h2 id="runner-application-heading" className="mt-2 text-xl font-bold">
        {hasRunnerAccess ? "Runner access" : "Apply to become a runner"}
      </h2>
      {hasRunnerAccess ? (
        <>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Runner access is enabled for this account.
          </p>
          <Link
            href="/runner"
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
          >
            Open runner workspace
          </Link>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Explore the application form. This preview does not collect identity
            documents or banking details, save an application, or submit
            anything. Use the ERS mobile app for the official application.
          </p>
          <Link
            href="/become-a-runner"
            className="mt-4 inline-flex min-h-11 items-center rounded-full border border-[#68e992]/40 px-5 text-sm font-bold text-[#a5f2bd] transition hover:bg-[#19c963]/10"
          >
            Learn about becoming a Runner
          </Link>
          <button
            type="button"
            onClick={() => {
              setShowForm((visible) => !visible);
              setPreviewReady(false);
              setError("");
            }}
            aria-expanded={showForm}
            className="mt-3 inline-flex min-h-11 items-center rounded-full border border-[#68e992]/40 px-5 text-sm font-bold text-[#a5f2bd] transition hover:bg-[#19c963]/10"
          >
            {showForm ? "Close application preview" : "Preview application form"}
          </button>

          {showForm && (
            <form onSubmit={previewDraft} className="mt-6 space-y-4">
              <div>
                <label htmlFor="runner-full-name" className="text-sm font-semibold text-white/85">
                  Full name
                </label>
                <input
                  id="runner-full-name"
                  autoComplete="name"
                  required
                  value={draft.fullName}
                  onChange={(event) =>
                    updateDraft("fullName", event.target.value)
                  }
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="runner-phone" className="text-sm font-semibold text-white/85">
                  Phone number
                </label>
                <input
                  id="runner-phone"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={draft.phone}
                  onChange={(event) => updateDraft("phone", event.target.value)}
                  className={fieldClass}
                />
              </div>
              <div>
                <label htmlFor="runner-service-area" className="text-sm font-semibold text-white/85">
                  Preferred service area
                </label>
                <select
                  id="runner-service-area"
                  required
                  value={draft.serviceArea}
                  onChange={(event) =>
                    updateDraft("serviceArea", event.target.value)
                  }
                  className={fieldClass}
                >
                  <option value="">Choose an area</option>
                  <option value="Lagos Island">Lagos Island</option>
                  <option value="Ikeja">Ikeja</option>
                  <option value="Yaba and Surulere">Yaba and Surulere</option>
                </select>
              </div>
              {error && (
                <p role="alert" className="text-sm text-red-200">
                  {error}
                </p>
              )}
              <button
                type="submit"
                className="min-h-11 rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
              >
                Review preview
              </button>
            </form>
          )}

          {previewReady && (
            <p
              role="status"
              className="mt-4 rounded-xl border border-[#68e992]/20 bg-[#19c963]/[0.06] px-4 py-3 text-sm text-[#a5f2bd]"
            >
              Application preview ready. Nothing was saved or submitted.
            </p>
          )}
        </>
      )}

      <details className="mt-6 border-t border-white/[0.08] pt-4">
        <summary className="min-h-10 cursor-pointer text-sm font-semibold text-white/75 outline-none focus-visible:ring-2 focus-visible:ring-[#19c963]">
          View sample application status messages
        </summary>
        <p className="mt-2 text-xs leading-5 text-white/45">
          These are examples only, not this account’s application status.
        </p>
        <ul className="mt-3 space-y-3">
          {RUNNER_APPLICATION_STATUS_EXAMPLES.map((example) => (
            <li
              key={example.status}
              className="rounded-2xl border border-white/10 bg-black/10 p-4"
            >
              <p className="text-sm font-semibold text-white">
                Sample: {example.label}
              </p>
              <p className="mt-1 text-sm leading-5 text-white/55">
                {example.message}
              </p>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
