import { CUSTOMER_TRANSACTIONS_FIXTURE } from "../../../lib/customer-dashboard-data";
import CustomerPageHeader from "../page-header";
import TransactionHistory from "../transaction-history";

export default function CustomerTransactionsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <CustomerPageHeader
        title="Transactions"
        description="Explore transaction history controls with clearly labelled sample records."
      />
      <div className="max-w-5xl">
        <TransactionHistory transactions={CUSTOMER_TRANSACTIONS_FIXTURE} />
      </div>
    </main>
  );
}
