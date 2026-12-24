import { requireWorkspaceUser } from "../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import RunnerPageHeader from "../page-header";
import RunnerPreviewNotice from "../preview-notice";
import RunnerProfileSettings from "../profile-settings";

export const dynamic = "force-dynamic";

export default async function RunnerProfilePage() {
  const supabase = await createSupabaseServerClient();
  const { user, profile } = await requireWorkspaceUser(supabase, "runner");

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <RunnerPageHeader
        title="Profile and settings"
        description="Review the signed-in account details and preview local runner preferences."
      />
      <RunnerPreviewNotice>
        Preferences on this page are local previews and are not saved to your
        account.
      </RunnerPreviewNotice>
      <RunnerProfileSettings
        fullName={profile?.full_name ?? ""}
        email={user?.email ?? null}
      />
    </main>
  );
}
