import {
  RUNNER_VERIFICATION_STATUS_EXAMPLES,
} from "../../lib/runner-dashboard-data";

export default function RunnerVerificationStatus() {
  return (
    <section className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Account capability
      </p>
      <h2 className="mt-2 text-xl font-bold text-white">
        Runner access is active
      </h2>
      <p className="mt-2 text-sm leading-6 text-white/60">
        This protected workspace is available because the existing account
        capability resolver permits runner access.
      </p>

      <div className="mt-7 border-t border-white/[0.08] pt-5">
        <h3 className="font-semibold text-white">
          Example verification statuses
        </h3>
        <p className="mt-2 text-sm leading-6 text-white/50">
          These are examples only, not a status lookup for your application.
          Official verification and document submission remain subject to the
          existing ERS KYC process.
        </p>
        <ul className="mt-4 grid gap-3 lg:grid-cols-3">
          {RUNNER_VERIFICATION_STATUS_EXAMPLES.map((example) => (
            <li
              key={example.status}
              className="rounded-2xl border border-white/10 bg-black/10 p-4"
            >
              <span className="inline-flex rounded-full border border-white/15 px-2.5 py-1 text-[11px] font-semibold text-white/70">
                Sample: {example.label}
              </span>
              <p className="mt-3 text-sm leading-5 text-white/60">
                {example.message}
              </p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs leading-5 text-white/40">
          This web preview does not collect, upload, or store identity
          documents.
        </p>
      </div>
    </section>
  );
}
