import {
  RUNNER_AVAILABLE_ERRANDS_FIXTURE,
  type RunnerErrand,
  type RunnerPreviewState,
} from "../../../lib/runner-dashboard-data";
import RunnerErrandBoard from "../errand-board";
import RunnerPageHeader from "../page-header";
import RunnerPreviewNotice from "../preview-notice";

const errandsState: RunnerPreviewState<readonly RunnerErrand[]> = {
  status: "ready",
  data: RUNNER_AVAILABLE_ERRANDS_FIXTURE,
};

export default function RunnerErrandsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <RunnerPageHeader
        title="Available errands"
        description="Browse sample opportunities by location and review their details."
      />
      <RunnerPreviewNotice>
        These are sample errands. Preview acceptance will not reserve an errand
        or send an action to the ERS API.
      </RunnerPreviewNotice>
      <RunnerErrandBoard state={errandsState} />
    </main>
  );
}
