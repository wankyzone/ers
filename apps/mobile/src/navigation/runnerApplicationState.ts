import type { RunnerApplicationStatus } from '../services/api';

export function canAccessRunnerTab(
  status: RunnerApplicationStatus | null
): boolean {
  return status?.capabilities.runner === true;
}

export function getRunnerApplicationPresentation(
  status: RunnerApplicationStatus
): {
  title: string;
  message: string;
  actionLabel?: string;
} {
  switch (status.status) {
    case 'not_applied':
      return {
        title: 'Become an ERS Runner',
        message: 'Apply using your existing customer account.',
        actionLabel: 'Apply to become a Runner',
      };
    case 'pending':
      return {
        title: 'Application under review',
        message: status.has_documents === false
          ? 'Your personal KYC information is saved. Resume document upload to complete your application.'
          : 'Your application is awaiting admin review.',
        actionLabel: status.has_documents === false
          ? 'Resume document upload'
          : undefined,
      };
    case 'approved':
      return {
        title: 'Runner application approved',
        message: status.capabilities.runner
          ? 'Runner access is available. Your customer account remains active.'
          : 'Your approval is recorded, but runner access is not available yet. Contact support.',
      };
    case 'rejected':
      return {
        title: 'Application not approved',
        message: status.rejection_reason
          ? `${status.rejection_reason} Contact support to discuss this decision.`
          : 'Contact support to discuss this decision. Resubmission is not available from your account.',
      };
  }
}
