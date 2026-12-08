import {
  getCustomerErrandActivitySummary,
  type RecentCustomerErrand,
} from "../../lib/customer-dashboard-data";

export default function ErrandActivityOverview({
  errands,
}: {
  errands: readonly RecentCustomerErrand[];
}) {
  const summary = getCustomerErrandActivitySummary(errands);
  const items = [
    { label: "Total errands", value: summary.total },
    { label: "Finding a runner", value: summary.findingRunner },
    { label: "In progress", value: summary.inProgress },
    { label: "Completed", value: summary.completed },
  ];

  return (
    <section aria-label="Errand activity overview" className="mt-7">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-bold text-white">Errand activity</h2>
        <span className="text-xs text-white/45">Sample activity</span>
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {items.map(({ label, value }) => (
          <div
            key={label}
            className="rounded-2xl border border-white/10 bg-[#111a15] p-4"
          >
            <dt className="text-xs text-white/50">{label}</dt>
            <dd className="mt-2 text-2xl font-bold text-white">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
