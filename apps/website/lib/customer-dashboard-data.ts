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

export type RecentCustomerErrand = {
  id: string;
  title: string;
  createdAtLabel: string;
  pickupLocation: string;
  deliveryLocation: string;
  amountNgn: number;
  status: CustomerErrandStatus;
};

export const CUSTOMER_WORKSPACE_NAVIGATION = [
  { label: "Overview", href: "#overview" },
  { label: "My Errands", href: "#my-errands" },
  { label: "Wallet", href: "#wallet" },
  { label: "Transactions", href: "#transactions" },
  { label: "Profile and Settings", href: "#profile" },
] as const;

export function getCustomerNavigationHref(hash: string) {
  return (
    CUSTOMER_WORKSPACE_NAVIGATION.find(({ href }) => href === hash)?.href ?? null
  );
}

export const CUSTOMER_DASHBOARD_SAMPLE_NOTICE =
  "Sample data only — wallet and errand details are not live.";

export const CUSTOMER_WALLET_SUMMARY_FIXTURE: CustomerWalletSummary = {
  availableBalanceNgn: 28500,
  pendingNgn: 3500,
  inEscrowNgn: 10000,
};

export const RECENT_CUSTOMER_ERRANDS_FIXTURE: RecentCustomerErrand[] = [
  {
    id: "DEMO-1042",
    title: "Pick up groceries",
    createdAtLabel: "Today",
    pickupLocation: "Victoria Island",
    deliveryLocation: "Ikoyi",
    amountNgn: 7500,
    status: "in_progress",
  },
  {
    id: "DEMO-1038",
    title: "Collect a document",
    createdAtLabel: "Yesterday",
    pickupLocation: "Yaba",
    deliveryLocation: "Surulere",
    amountNgn: 4200,
    status: "finding_runner",
  },
  {
    id: "DEMO-1029",
    title: "Deliver a small package",
    createdAtLabel: "2 days ago",
    pickupLocation: "Lekki Phase 1",
    deliveryLocation: "Oniru",
    amountNgn: 6000,
    status: "completed",
  },
];

export function formatNairaAmount(amount: number) {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    currencyDisplay: "narrowSymbol",
    maximumFractionDigits: 0,
  }).format(amount);
}
