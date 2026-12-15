import Link from "next/link";
import { redirect } from "next/navigation";
import CustomerSignOut from "../../../customer/sign-out";
import {
  requireWorkspaceUser,
} from "../../../../lib/customer-profile";
import { createSupabaseServerClient } from "../../../../lib/supabase/server";
import { getWorkspaceLayoutDecision } from "../../../../lib/workspace-page-access";

export const dynamic = "force-dynamic";

export default async function RunnerApplicationPage() {
  const supabase = await createSupabaseServerClient();
  const access = await requireWorkspaceUser(supabase, "customer");

  if (access.capabilities.runner) redirect("/runner");

  const decision = getWorkspaceLayoutDecision(access, "customer");
  if (decision.kind === "redirect") redirect(decision.destination);

  return (
    <main className="min-h-screen bg-[#080d0a] px-4 py-12 text-white sm:px-6 sm:py-20">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/"
          className="text-sm font-bold uppercase tracking-[0.2em] text-[#68e992]"
        >
          ERS
        </Link>
        <section className="mt-8 rounded-[28px] border border-white/10 bg-[#111a15] p-6 sm:p-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Runner application
          </p>
          <h1 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-5xl">
            Your Runner application is being prepared.
          </h1>
          <p className="mt-5 text-base leading-7 text-white/60">
            The official application experience is not available on this website
            yet. This placeholder does not collect identity documents, save an
            application or submit any verification data.
          </p>
          <p className="mt-4 text-sm leading-6 text-white/55">
            Your existing Customer account remains available while this
            experience is being prepared.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/customer"
              className="inline-flex min-h-12 items-center justify-center rounded-full bg-[#19c963] px-6 py-3 text-sm font-bold text-[#07110b]"
            >
              Return to Customer workspace
            </Link>
            <CustomerSignOut />
          </div>
        </section>
      </div>
    </main>
  );
}
