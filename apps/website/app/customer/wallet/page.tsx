import {
  CUSTOMER_DASHBOARD_SAMPLE_NOTICE,
  CUSTOMER_WALLET_SUMMARY_FIXTURE,
  type CustomerDashboardState,
  type CustomerWalletSummary,
} from "../../../lib/customer-dashboard-data";
import CustomerPageHeader from "../page-header";
import WalletSummary from "../wallet-summary";
import WalletFundingPreview from "../wallet-funding-preview";

const walletState: CustomerDashboardState<CustomerWalletSummary> = {
  status: "ready",
  data: CUSTOMER_WALLET_SUMMARY_FIXTURE,
};

export default function CustomerWalletPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <CustomerPageHeader
        title="Wallet"
        description="Review an illustrative wallet summary. Account funding is not available in this preview."
      />
      <div className="max-w-3xl">
        <WalletSummary state={walletState} />
        <p className="mt-4 rounded-2xl border border-white/10 bg-[#111a15] p-4 text-sm leading-6 text-white/55">
          {CUSTOMER_DASHBOARD_SAMPLE_NOTICE} No live balance is connected.
        </p>
        <WalletFundingPreview />
      </div>
    </main>
  );
}
