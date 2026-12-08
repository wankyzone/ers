import RunnerPageHeader from "../page-header";
import RunnerPreviewNotice from "../preview-notice";
import RunnerVerificationStatus from "../verification-status";

export default function RunnerVerificationPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <RunnerPageHeader
        title="Verification"
        description="Review the account access state and examples of the runner verification journey."
      />
      <RunnerPreviewNotice>
        This page does not load application status or handle KYC submissions.
        Official verification and document submission remain subject to the
        existing ERS KYC process.
      </RunnerPreviewNotice>
      <RunnerVerificationStatus />
    </main>
  );
}
