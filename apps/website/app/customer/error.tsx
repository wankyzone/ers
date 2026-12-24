"use client";

export default function CustomerDashboardError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-[60vh] max-w-2xl flex-col justify-center px-4 py-12 text-white sm:px-6">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Customer workspace
      </p>
      <h1 className="mt-3 font-display text-3xl font-extrabold">
        We couldn’t load your customer workspace
      </h1>
      <p className="mt-3 text-sm leading-6 text-white/60">
        Your account details are safe. Please try loading the workspace again.
      </p>
      <button
        type="button"
        onClick={() => reset()}
        className="mt-6 min-h-11 w-fit rounded-full bg-[#19c963] px-5 py-2 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
      >
        Try again
      </button>
    </main>
  );
}
