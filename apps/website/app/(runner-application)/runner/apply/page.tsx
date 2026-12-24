import { redirect } from "next/navigation";
import {
  requireWorkspaceUser,
} from "../../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import { getWorkspaceLayoutDecision } from "../../../../lib/workspace-page-access";
import RunnerApplicationForm from "./runner-application-form";

export const dynamic = "force-dynamic";

export default async function RunnerApplicationPage() {
  const supabase = await createSupabaseServerClient();
  const access = await requireWorkspaceUser(supabase, "customer");

  if (access.capabilities.runner) redirect("/runner");

  const decision = getWorkspaceLayoutDecision(access, "customer");
  if (decision.kind === "redirect") redirect(decision.destination);

  let apiOrigin: string | null = null;
  try {
    const configuredApiUrl = process.env.ERS_API_BASE_URL;
    if (configuredApiUrl) {
      const apiUrl = new URL(configuredApiUrl);
      if (
        !apiUrl.username &&
        !apiUrl.password &&
        (apiUrl.protocol === "https:" ||
          (process.env.NODE_ENV !== "production" &&
            apiUrl.protocol === "http:"))
      ) {
        apiOrigin = apiUrl.origin;
      }
    }
  } catch {
    apiOrigin = null;
  }

  return (
    <RunnerApplicationForm
      initialName={access.profile?.full_name ?? ""}
      runnerCapabilityUnavailable={access.status === "capability_unavailable"}
      apiOrigin={apiOrigin}
    />
  );
}
