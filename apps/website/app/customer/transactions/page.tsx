import CustomerPageHeader from "../page-header";

export default function CustomerTransactionsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <CustomerPageHeader
        title="Transactions"
        description="Transaction history is not connected in this preview."
      />
      <section
        aria-labelledby="transactions-empty-heading"
        className="max-w-3xl rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
      >
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/40">
          No live activity
        </p>
        <h2
          id="transactions-empty-heading"
          className="mt-2 text-xl font-bold text-white"
        >
          Transaction history unavailable
        </h2>
        <p role="status" className="mt-3 text-sm leading-6 text-white/55">
          Transactions will appear here when the customer history view is
          connected. No payment activity is shown.
        </p>
      </section>
    </main>
  );
}
