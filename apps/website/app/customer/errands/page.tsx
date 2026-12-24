import {
  CUSTOMER_ERRANDS_FIXTURE,
  type CustomerDashboardState,
  type RecentCustomerErrand,
} from "../../../lib/customer-dashboard-data";
import CustomerPageHeader from "../page-header";
import ErrandForm from "../errand-form";
import ErrandActivityList from "../errand-activity-list";

const recentErrandsState: CustomerDashboardState<
  readonly RecentCustomerErrand[]
> = {
  status: "ready",
  data: CUSTOMER_ERRANDS_FIXTURE,
};

export default function CustomerErrandsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <CustomerPageHeader
        title="My Errands"
        description="Review sample activity and tracking details, or create a real errand."
      />
      <div className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
        <ErrandActivityList state={recentErrandsState} />
        <div id="new-errand" className="scroll-mt-24">
          <ErrandForm />
        </div>
      </div>
    </main>
  );
}
