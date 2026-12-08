import { requireCustomerUser } from "../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../lib/supabase/server";
import CustomerPageHeader from "../page-header";
import ProfileForm from "../profile-form";
import ProfileSettings from "../profile-settings";
import RunnerApplicationPreview from "../runner-application-preview";

export default async function CustomerProfilePage() {
  const supabase = await createSupabaseServerClient();
  const { user, profile, capabilities } = await requireCustomerUser(supabase);

  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <CustomerPageHeader
        title="Profile and Settings"
        description="Manage the customer profile details associated with your account."
      />
      <section className="max-w-3xl rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-start">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Account
            </p>
            <h2 className="mt-2 text-xl font-bold">Profile details</h2>
          </div>
          <p className="text-sm text-white/50">{user?.email}</p>
        </div>
        <ProfileForm initialName={profile?.full_name ?? ""} />
      </section>
      <ProfileSettings />
      <RunnerApplicationPreview
        initialName={profile?.full_name ?? ""}
        hasRunnerAccess={capabilities.runner}
      />
    </main>
  );
}
