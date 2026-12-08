import { formatNairaAmount } from "./format-currency.ts";

export type RunnerErrandStatus = "created" | "accepted" | "completed";

export type RunnerErrandTimelineEntry = {
  label: string;
  dateLabel: string;
  status: "complete" | "current" | "upcoming";
};

export type RunnerErrand = {
  id: string;
  title: string;
  description: string;
  pickupLocation: string;
  destination: string;
  serviceArea: string;
  offeredPriceNgn: number;
  createdAt: string;
  status: RunnerErrandStatus;
  timeline: readonly RunnerErrandTimelineEntry[];
};

export type RunnerErrandFilter =
  | "all"
  | "Lagos Island"
  | "Ikeja"
  | "Yaba and Surulere";

export type RunnerTransactionType =
  | "release"
  | "deposit"
  | "withdrawal"
  | "refund";

export type RunnerTransactionStatus = "completed" | "pending" | "failed";

export type RunnerTransaction = {
  id: string;
  description: string;
  type: RunnerTransactionType;
  amountNgn: number;
  status: RunnerTransactionStatus;
  date: string;
};

export type RunnerTransactionFilters = {
  type: "all" | RunnerTransactionType;
  status: "all" | RunnerTransactionStatus;
  month: "all" | string;
};

export type RunnerPreviewAction = "accept" | "pickup" | "complete";

export type RunnerPreviewState<T> =
  | { status: "loading" }
  | { status: "empty" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };

export const RUNNER_ERRANDS_FIXTURE: RunnerErrand[] = [
  {
    id: "DEMO-R-401",
    title: "Collect a pharmacy order",
    description:
      "Pick up a sealed order from the pharmacy counter and deliver it to the customer.",
    pickupLocation: "Adeola Odeku Street, Victoria Island",
    destination: "Alexander Road, Ikoyi",
    serviceArea: "Lagos Island",
    offeredPriceNgn: 8500,
    createdAt: "2026-12-06T09:10:00.000Z",
    status: "created",
    timeline: [
      { label: "Errand posted", dateLabel: "Today, 9:10 AM", status: "complete" },
      { label: "Runner accepts errand", dateLabel: "Awaiting runner", status: "current" },
      { label: "Pickup confirmed", dateLabel: "Not started", status: "upcoming" },
      { label: "Delivery completed", dateLabel: "Not started", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-R-402",
    title: "Deliver office documents",
    description:
      "Collect a document envelope from reception and deliver it to the listed office.",
    pickupLocation: "Yaba, Herbert Macaulay Way",
    destination: "Surulere, Ogunlana Drive",
    serviceArea: "Yaba and Surulere",
    offeredPriceNgn: 6200,
    createdAt: "2026-12-06T08:42:00.000Z",
    status: "created",
    timeline: [
      { label: "Errand posted", dateLabel: "Today, 8:42 AM", status: "complete" },
      { label: "Runner accepts errand", dateLabel: "Awaiting runner", status: "current" },
      { label: "Pickup confirmed", dateLabel: "Not started", status: "upcoming" },
      { label: "Delivery completed", dateLabel: "Not started", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-R-403",
    title: "Pick up a grocery order",
    description:
      "Collect a prepaid grocery order and bring it to the customer’s residence.",
    pickupLocation: "Ikeja City Mall, Alausa",
    destination: "Adeniyi Jones, Ikeja",
    serviceArea: "Ikeja",
    offeredPriceNgn: 7300,
    createdAt: "2026-12-05T16:25:00.000Z",
    status: "created",
    timeline: [
      { label: "Errand posted", dateLabel: "Yesterday, 4:25 PM", status: "complete" },
      { label: "Runner accepts errand", dateLabel: "Awaiting runner", status: "current" },
      { label: "Pickup confirmed", dateLabel: "Not started", status: "upcoming" },
      { label: "Delivery completed", dateLabel: "Not started", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-R-404",
    title: "Deliver a small package",
    description: "Transport a sealed package to the customer’s front desk.",
    pickupLocation: "Oniru, Victoria Island",
    destination: "Lekki Phase 1",
    serviceArea: "Lagos Island",
    offeredPriceNgn: 9100,
    createdAt: "2026-12-06T07:55:00.000Z",
    status: "accepted",
    timeline: [
      { label: "Errand accepted", dateLabel: "Today, 8:03 AM", status: "complete" },
      { label: "Travel to pickup", dateLabel: "In progress", status: "current" },
      { label: "Pickup confirmation", dateLabel: "Awaiting pickup", status: "upcoming" },
      { label: "Delivery completion", dateLabel: "Awaiting pickup", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-R-405",
    title: "Collect a signed envelope",
    description: "Collect a signed envelope from the office reception.",
    pickupLocation: "Maryland, Ikorodu Road",
    destination: "Ikeja GRA",
    serviceArea: "Ikeja",
    offeredPriceNgn: 6800,
    createdAt: "2026-12-06T07:20:00.000Z",
    status: "accepted",
    timeline: [
      { label: "Errand accepted", dateLabel: "Today, 7:34 AM", status: "complete" },
      { label: "Pickup confirmed", dateLabel: "Today, 8:02 AM", status: "complete" },
      { label: "Travel to destination", dateLabel: "In progress", status: "current" },
      { label: "Delivery completion", dateLabel: "Awaiting delivery", status: "upcoming" },
    ],
  },
  {
    id: "DEMO-R-406",
    title: "Deliver a document envelope",
    description: "Deliver a document envelope to the listed business address.",
    pickupLocation: "Ikeja, Allen Avenue",
    destination: "Opebi, Ikeja",
    serviceArea: "Ikeja",
    offeredPriceNgn: 5400,
    createdAt: "2026-12-04T10:30:00.000Z",
    status: "completed",
    timeline: [
      { label: "Errand accepted", dateLabel: "Dec 4, 10:42 AM", status: "complete" },
      { label: "Pickup confirmed", dateLabel: "Dec 4, 11:05 AM", status: "complete" },
      { label: "Delivery completed", dateLabel: "Dec 4, 11:46 AM", status: "complete" },
    ],
  },
];

export const RUNNER_AVAILABLE_ERRANDS_FIXTURE = RUNNER_ERRANDS_FIXTURE.filter(
  (errand) => errand.status === "created",
);

export const RUNNER_ACTIVE_ERRANDS_FIXTURE = RUNNER_ERRANDS_FIXTURE.filter(
  (errand) => errand.status === "accepted",
);

export const RUNNER_COMPLETED_ERRANDS_FIXTURE = RUNNER_ERRANDS_FIXTURE.filter(
  (errand) => errand.status === "completed",
);

export const RUNNER_EARNINGS_OVERVIEW_FIXTURE = {
  sampleAmountNgn: 68400,
  periodLabel: "Illustrative sample period",
  note: "Sample figure only. It is not calculated from these errands and does not estimate a runner share or payout.",
};

export const RUNNER_PERFORMANCE_FIXTURE = {
  ratingLabel: "4.8 / 5",
  onTimeLabel: "92%",
  note: "Illustrative sample metrics, not account performance.",
};

export const RUNNER_WALLET_FIXTURE = {
  sampleBalanceNgn: 21400,
  note: "Illustrative balance only. Not a live balance or payout estimate.",
};

export const RUNNER_TRANSACTIONS_FIXTURE: RunnerTransaction[] = [
  {
    id: "DEMO-R-TX-81",
    description: "Errand release · Deliver a document envelope",
    type: "release",
    amountNgn: 5400,
    status: "completed",
    date: "2026-12-04",
  },
  {
    id: "DEMO-R-TX-80",
    description: "Errand release · Pharmacy order",
    type: "release",
    amountNgn: 7200,
    status: "pending",
    date: "2026-12-03",
  },
  {
    id: "DEMO-R-TX-78",
    description: "Wallet funding · Sample record",
    type: "deposit",
    amountNgn: 12000,
    status: "completed",
    date: "2026-11-29",
  },
  {
    id: "DEMO-R-TX-75",
    description: "Withdrawal · Sample record",
    type: "withdrawal",
    amountNgn: 18000,
    status: "failed",
    date: "2026-11-21",
  },
  {
    id: "DEMO-R-TX-73",
    description: "Refund · Errand adjustment",
    type: "refund",
    amountNgn: 1600,
    status: "completed",
    date: "2026-11-18",
  },
];

export const RUNNER_TRANSACTION_TYPE_LABELS: Record<
  RunnerTransactionType,
  string
> = {
  release: "Errand release",
  deposit: "Wallet funding",
  withdrawal: "Withdrawal",
  refund: "Refund",
};

export const RUNNER_TRANSACTION_STATUS_LABELS: Record<
  RunnerTransactionStatus,
  string
> = {
  completed: "Completed",
  pending: "Pending",
  failed: "Failed",
};

export const RUNNER_VERIFICATION_STATUS_EXAMPLES = [
  {
    status: "pending",
    label: "Pending review",
    message: "Sample: your application is awaiting admin review.",
  },
  {
    status: "approved",
    label: "Approved",
    message: "Sample: approval is recorded and runner capability is enabled.",
  },
  {
    status: "rejected",
    label: "Not approved",
    message: "Sample: contact ERS support for guidance on next steps.",
  },
] as const;

export const RUNNER_PREFERENCES_FIXTURE = {
  errandNotifications: true,
  emailUpdates: true,
};

export function filterRunnerErrands(
  errands: readonly RunnerErrand[],
  area: RunnerErrandFilter,
  search: string,
) {
  const query = search.trim().toLowerCase();
  return errands.filter((errand) => {
    const matchesArea = area === "all" || errand.serviceArea === area;
    const searchableText = [
      errand.title,
      errand.description,
      errand.pickupLocation,
      errand.destination,
      errand.serviceArea,
    ]
      .join(" ")
      .toLowerCase();
    return matchesArea && (!query || searchableText.includes(query));
  });
}

export function filterRunnerTransactions(
  transactions: readonly RunnerTransaction[],
  filters: RunnerTransactionFilters,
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

export function getRunnerTransactionMonth(date: string) {
  return date.slice(0, 7);
}

export function formatRunnerDate(date: string) {
  return new Intl.DateTimeFormat("en-NG", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T00:00:00Z`));
}

export function getRunnerActionPreviewMessage(action: RunnerPreviewAction) {
  const actionLabels: Record<RunnerPreviewAction, string> = {
    accept: "Acceptance",
    pickup: "Pickup confirmation",
    complete: "Delivery completion",
  };
  return `${actionLabels[action]} preview only. No runner action was sent and no errand status changed.`;
}

export { formatNairaAmount };
