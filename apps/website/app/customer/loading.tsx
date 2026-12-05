export default function CustomerDashboardLoading() {
  return (
    <main
      aria-busy="true"
      className="mx-auto max-w-7xl animate-pulse px-4 py-10 sm:px-6 sm:py-12"
    >
      <span className="sr-only">Loading your customer workspace</span>
      <div className="h-3 w-36 rounded bg-white/10" />
      <div className="mt-4 h-10 max-w-md rounded bg-white/10" />
      <div className="mt-3 h-4 max-w-xl rounded bg-white/5" />
      <div className="mt-8 h-14 rounded-2xl bg-white/5" />
      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div className="h-64 rounded-3xl bg-white/5" />
        <div className="h-64 rounded-3xl bg-white/5" />
      </div>
      <div className="mt-8 h-80 rounded-3xl bg-white/5" />
    </main>
  );
}
