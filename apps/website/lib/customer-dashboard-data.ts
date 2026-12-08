export { formatNairaAmount } from "./format-currency.ts";

export type CustomerDashboardState<T> =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

export type CustomerWalletSummary = {
  availableBalanceNgn: number;
  pendingNgn: number;
  inEscrowNgn: number;
};

export type CustomerErrandStatus =
  | "finding_runner"
  | "in_progress"
  | "completed";

export type CustomerErrandTimelineEntry = {
  label: string;
  dateLabel: string;
  status: "complete" | "current" | "upcoming";
};

export type RecentCustomerErrand = {
  id: string;
  title: string;
  description: string;
  createdAtLabel: string;
  pickupLocation: string;
  deliveryLocation: string;
  amountNgn: number;
  status: CustomerErrandStatus;
  timeline: readonly CustomerErrandTimelineEntry[];
};

export type CustomerErrandFilter = "all" | CustomerErrandStatus;

export type CustomerTransactionType =
  | "errand_payment"
  | "wallet_funding"
  | "refund";

export type CustomerTransactionStatus =
  | "completed"
  | "pending"
  | "failed";

export type CustomerTransaction = {
  id: string;
  description: string;
  type: CustomerTransactionType;
  amountNgn: number;
  direction: "debit" | "credit";
  status: CustomerTransactionStatus;
  date: string;
};

export type CustomerTransactionFilters = {
  type: "all" | CustomerTransactionType;
  status: "all" | CustomerTransactionStatus;
  month: "all" | string;
};

export type RunnerApplicationPreviewStatus =
  | "pending"
  | "approved"
  | "rejected";

export type RunnerApplicationStatusExample = {
  status: RunnerApplicationPreviewStatus;
  label: string;
  message: string;
};

export type RunnerApplicationDraft = {
  fullName: string;
  phone: string;
  serviceArea: string;
};

export type FundingPreviewStatus = "pending" | "completed" | "failed";

export type FundingPreviewExample = {
  status: FundingPreviewStatus;
  label: string;
  message: string;
};

export const CUSTOMER_WORKSPACE_NAVIGATION = [
  { label: "Overview", href: "/customer" },
  { label: "My Errands", href: "/customer/errands" },
  { label: "Wallet", href: "/customer/wallet" },
  { label: "Transactions", href: "/customer/transactions" },
  { label: "Profile and Settings", href: "/customer/profile" },
] as const;

export const CUSTOMER_DASHBOARD_SAMPLE_NOTICE =
  "Sample data only — wallet and errand details are not live.";

export const CUSTOMER_WALLET_SUMMARY_FIXTURE: CustomerWalletSummary = {
  availableBalanceNgn: 28500,
  pendingNgn: 3500,
  inEscrowNgn: 10000,
};

export const CUSTOMER_ERRANDS_FIXTURE: RecentCustomerErrand[] = [
  {
    id: "DEMO-1042",
    title: "Pick up groceries",
    description: "Collect groceries from the market and bring them to the office.",
    createdAtLabel: "Today",
    pickupLocation: "Victoria Island",
    deliveryLocation: "Ikoyi",
    amountNgn: 7500,
    status: "in_progress",
    timeline: [
      { label: "Errand request placed", dateLabel: "Today, 9:15 AM", status: "complete" },
      { label: "Runner assigned", dateLabel: "Today, 9:32 AM", status: "complete" },
      { label: "Pickup confirmed", dateLabel: "Today, 10:05 AM", status: "current" },
      { label: "Delivery completed", dateLabel: "Awaiting update", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-1038",
    title: "Collect a document",
    description: "Pick up a signed document from the front desk.",
    createdAtLabel: "Yesterday",
    pickupLocation: "Yaba",
    deliveryLocation: "Surulere",
    amountNgn: 4200,
    status: "finding_runner",
    timeline: [
      { label: "Errand request placed", dateLabel: "Yesterday, 2:10 PM", status: "complete" },
      { label: "Finding a nearby runner", dateLabel: "In progress", status: "current" },
      { label: "Pickup confirmed", dateLabel: "Waiting for runner", status: "upcoming" },
      { label: "Delivery completed", dateLabel: "Waiting for runner", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-1029",
    title: "Deliver a small package",
    description: "Deliver a sealed package to the reception desk.",
    createdAtLabel: "2 days ago",
    pickupLocation: "Lekki Phase 1",
    deliveryLocation: "Oniru",
    amountNgn: 6000,
    status: "completed",
    timeline: [
      { label: "Errand request placed", dateLabel: "Dec 3, 8:20 AM", status: "complete" },
      { label: "Runner assigned", dateLabel: "Dec 3, 8:41 AM", status: "complete" },
      { label: "Pickup confirmed", dateLabel: "Dec 3, 9:12 AM", status: "complete" },
      { label: "Delivery completed", dateLabel: "Dec 3, 10:03 AM", status: "complete" },
    ],
  },
];

export const RECENT_CUSTOMER_ERRANDS_FIXTURE =
  CUSTOMER_ERRANDS_FIXTURE.slice(0, 3);

export function getCustomerErrandActivitySummary(
  errands: readonly RecentCustomerErrand[],
) {
  return errands.reduce(
    (summary, errand) => {
      summary.total += 1;
      if (errand.status === "finding_runner") summary.findingRunner += 1;
      if (errand.status === "in_progress") summary.inProgress += 1;
      if (errand.status === "completed") summary.completed += 1;
      return summary;
    },
    { total: 0, findingRunner: 0, inProgress: 0, completed: 0 },
  );
}

export function filterCustomerErrands(
  errands: readonly RecentCustomerErrand[],
  status: CustomerErrandFilter,
) {
  return status === "all"
    ? [...errands]
    : errands.filter((errand) => errand.status === status);
}

export const CUSTOMER_TRANSACTIONS_FIXTURE: CustomerTransaction[] = [
  {
    id: "DEMO-TX-2081",
    description: "Errand payment · Pick up groceries",
    type: "errand_payment",
    amountNgn: 7500,
    direction: "debit",
    status: "completed",
    date: "2026-12-05",
  },
  {
    id: "DEMO-TX-2074",
    description: "Wallet funding · Bank transfer",
    type: "wallet_funding",
    amountNgn: 25000,
    direction: "credit",
    status: "completed",
    date: "2026-12-04",
  },
  {
    id: "DEMO-TX-2068",
    description: "Errand payment · Collect a document",
    type: "errand_payment",
    amountNgn: 4200,
    direction: "debit",
    status: "pending",
    date: "2026-12-03",
  },
  {
    id: "DEMO-TX-2059",
    description: "Refund · Errand cancellation",
    type: "refund",
    amountNgn: 3200,
    direction: "credit",
    status: "completed",
    date: "2026-11-29",
  },
  {
    id: "DEMO-TX-2043",
    description: "Wallet funding · Card",
    type: "wallet_funding",
    amountNgn: 10000,
    direction: "credit",
    status: "failed",
    date: "2026-11-22",
  },
];

export function filterCustomerTransactions(
  transactions: readonly CustomerTransaction[],
  filters: CustomerTransactionFilters,
) {
  return transactions.filter((transaction) => {
    const matchesType =
      filters.type === "all" || transaction.type === filters.type;
    const matchesStatus =
      filters.status === "all" || transaction.status === filters.status;
    const matchesMonth =
      filters.month === "all" || transaction.date.startsWith(filters.month);
    return matchesType && matchesStatus && matchesMonth;
  });
}

export function getTransactionMonth(date: string) {
  return date.slice(0, 7);
}

export function formatTransactionDate(date: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export const CUSTOMER_TRANSACTION_TYPE_LABELS: Record<
  CustomerTransactionType,
  string
> = {
  errand_payment: "Errand payment",
  wallet_funding: "Wallet funding",
  refund: "Refund",
};

export const CUSTOMER_TRANSACTION_STATUS_LABELS: Record<
  CustomerTransactionStatus,
  string
> = {
  completed: "Completed",
  pending: "Pending",
  failed: "Failed",
};

export const RUNNER_APPLICATION_STATUS_EXAMPLES: readonly RunnerApplicationStatusExample[] =
  [
    {
      status: "pending",
      label: "Pending review",
      message: "Your application is awaiting admin review.",
    },
    {
      status: "approved",
      label: "Approved",
      message:
        "Runner access is available only when the account capability is enabled.",
    },
    {
      status: "rejected",
      label: "Not approved",
      message: "Contact ERS support for guidance on next steps.",
    },
  ];

export const CUSTOMER_PREFERENCES_FIXTURE = {
  errandUpdates: true,
  productNews: false,
};

export const WALLET_FUNDING_FEEDBACK_EXAMPLES: readonly FundingPreviewExample[] =
  [
    {
      status: "pending",
      label: "Pending",
      message: "Sample: payment confirmation is pending. No payment was made.",
    },
    {
      status: "completed",
      label: "Completed",
      message: "Sample: payment confirmed. This is not a real transaction.",
    },
    {
      status: "failed",
      label: "Failed",
      message: "Sample: payment could not be confirmed. No payment was made.",
    },
  ];

export function validateFundingPreviewAmount(value: string) {
  const amount = Number(value);
  return Number.isSafeInteger(amount) && amount > 0;
}

export function validateRunnerApplicationDraft(
  draft: RunnerApplicationDraft,
) {
  if (!draft.fullName.trim()) return "Enter your full name.";
  if (!draft.phone.trim()) return "Enter a phone number.";
  if (!draft.serviceArea.trim()) return "Choose a preferred service area.";
  return null;
}
