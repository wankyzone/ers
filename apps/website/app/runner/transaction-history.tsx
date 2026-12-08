"use client";

import { useMemo, useState } from "react";
import {
  filterRunnerTransactions,
  formatNairaAmount,
  formatRunnerDate,
  getRunnerTransactionMonth,
  RUNNER_TRANSACTION_STATUS_LABELS,
  RUNNER_TRANSACTION_TYPE_LABELS,
  type RunnerTransaction,
  type RunnerTransactionStatus,
  type RunnerTransactionType,
} from "../../lib/runner-dashboard-data";

const STATUS_STYLES: Record<RunnerTransactionStatus, string> = {
  completed: "border-[#68e992]/20 bg-[#19c963]/10 text-[#a5f2bd]",
  pending: "border-amber-300/20 bg-amber-300/10 text-amber-100",
  failed: "border-red-300/20 bg-red-300/10 text-red-100",
};

const TYPE_OPTIONS: Array<{
  value: "all" | RunnerTransactionType;
  label: string;
}> = [
  { value: "all", label: "All types" },
  { value: "release", label: "Errand releases" },
  { value: "deposit", label: "Wallet funding" },
  { value: "withdrawal", label: "Withdrawals" },
  { value: "refund", label: "Refunds" },
];

const STATUS_OPTIONS: Array<{
  value: "all" | RunnerTransactionStatus;
  label: string;
}> = [
  { value: "all", label: "All statuses" },
  { value: "completed", label: "Completed" },
  { value: "pending", label: "Pending" },
  { value: "failed", label: "Failed" },
];

export default function RunnerTransactionHistory({
  transactions,
}: {
  transactions: readonly RunnerTransaction[];
}) {
  const [type, setType] = useState<"all" | RunnerTransactionType>("all");
  const [status, setStatus] = useState<
    "all" | RunnerTransactionStatus
  >("all");
  const [month, setMonth] = useState<"all" | string>("all");
  const months = useMemo(
    () =>
      [...new Set(transactions.map(({ date }) => getRunnerTransactionMonth(date)))].sort(
        (left, right) => right.localeCompare(left),
      ),
    [transactions],
  );
  const visibleTransactions = filterRunnerTransactions(transactions, {
    type,
    status,
    month,
  });

  return (
    <section
      aria-labelledby="runner-transactions-heading"
      className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Sample transaction history
          </p>
          <h2 id="runner-transactions-heading" className="mt-2 text-xl font-bold">
            Earnings activity
          </h2>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <FilterSelect
            id="runner-transaction-type"
            label="Type"
            value={type}
            onChange={setType}
            options={TYPE_OPTIONS}
          />
          <FilterSelect
            id="runner-transaction-status"
            label="Status"
            value={status}
            onChange={setStatus}
            options={STATUS_OPTIONS}
          />
          <label className="flex flex-col gap-2 text-xs font-semibold text-white/65">
            Month
            <select
              value={month}
              onChange={(event) => setMonth(event.target.value)}
              className="min-h-11 rounded-xl border border-white/15 bg-[#111a15] px-3 text-sm text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
            >
              <option value="all">All dates</option>
              {months.map((value) => (
                <option key={value} value={value}>
                  {new Intl.DateTimeFormat("en-NG", {
                    month: "long",
                    year: "numeric",
                    timeZone: "UTC",
                  }).format(new Date(`${value}-01T00:00:00Z`))}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {visibleTransactions.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-white/15 p-6 text-center">
          <p className="font-semibold text-white">No matching transactions</p>
          <p className="mt-2 text-sm text-white/55">
            Try changing or clearing the filters.
          </p>
          <button
            type="button"
            onClick={() => {
              setType("all");
              setStatus("all");
              setMonth("all");
            }}
            className="mt-4 min-h-10 rounded-full border border-white/15 px-4 text-sm font-semibold text-white hover:border-[#68e992]/50"
          >
            Clear filters
          </button>
        </div>
      ) : (
        <ul className="mt-6 divide-y divide-white/[0.08]">
          {visibleTransactions.map((transaction) => (
            <li
              key={transaction.id}
              className="flex flex-col gap-3 py-4 first:pt-0 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="font-semibold text-white">
                  {transaction.description}
                </p>
                <p className="mt-1 text-xs text-white/45">
                  {RUNNER_TRANSACTION_TYPE_LABELS[transaction.type]} ·{" "}
                  {formatRunnerDate(transaction.date)} · {transaction.id}
                </p>
                <span
                  className={`mt-2 inline-flex rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLES[transaction.status]}`}
                >
                  {RUNNER_TRANSACTION_STATUS_LABELS[transaction.status]}
                </span>
              </div>
              <p className="shrink-0 text-sm font-bold text-white/85">
                {formatNairaAmount(transaction.amountNgn)}
              </p>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-xs leading-5 text-white/40">
        Sample records only. No payout, transfer, balance, or earnings
        calculation is performed.
      </p>
    </section>
  );
}

function FilterSelect<T extends string>({
  id,
  label,
  value,
  onChange,
  options,
}: {
  id: string;
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: Array<{ value: T; label: string }>;
}) {
  return (
    <label className="flex flex-col gap-2 text-xs font-semibold text-white/65">
      {label}
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value as T)}
        className="min-h-11 rounded-xl border border-white/15 bg-[#111a15] px-3 text-sm text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
