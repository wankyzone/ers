import Link from "next/link";

export default function RunnerApplicationPreview({
  hasRunnerAccess,
}: {
  hasRunnerAccess: boolean;
}) {
  return (
    <section
      aria-labelledby="runner-application-heading"
      className="mt-6 max-w-3xl rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Runner pathway
      </p>
      <h2 id="runner-application-heading" className="mt-2 text-xl font-bold">
        {hasRunnerAccess ? "Runner access" : "Apply to become a Runner"}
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
            Open Runner workspace
          </Link>
        </>
      ) : (
        <>
          <p className="mt-2 text-sm leading-6 text-white/60">
            Complete the secure Runner application using your existing ERS
            account. Your Customer access remains active while administrators
            review your application.
          </p>
          <Link
            href="/runner/apply"
            className="mt-4 inline-flex min-h-11 items-center rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
          >
            Start Runner application
          </Link>
        </>
      )}
    </section>
  );
}
