import {
  RUNNER_ACTIVE_ERRANDS_FIXTURE,
  type RunnerErrand,
  type RunnerPreviewState,
} from "../../../lib/runner-dashboard-data";
import ActiveErrands from "../active-errands";
import RunnerPageHeader from "../page-header";
import RunnerPreviewNotice from "../preview-notice";

const activeErrandsState: RunnerPreviewState<readonly RunnerErrand[]> = {
  status: "ready",
  data: RUNNER_ACTIVE_ERRANDS_FIXTURE,
};

export default function RunnerActivePage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <RunnerPageHeader
        title="Active errands"
        description="Review sample accepted errands, pickup and delivery details, and progress."
      />
      <RunnerPreviewNotice>
        Active errands and timelines are fixtures. Pickup confirmation and
        completion controls below are interaction previews only.
      </RunnerPreviewNotice>
      <ActiveErrands state={activeErrandsState} />
    </main>
  );
}
