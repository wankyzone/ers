import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Check,
  MapPin,
  Route,
  ShieldCheck,
  WalletCards,
} from "lucide-react";
import Footer from "../components/footer";
import Navbar from "../components/navbar";
import {
  getRunnerIntroductionApplicationHref,
  RUNNER_APPLICATION_LOGIN_PATH,
} from "../../lib/runner-introduction";
import {
  getSignedInAccountAccess,
} from "../../lib/customer-profile";
import { createSupabaseServerClient } from "../../lib/supabase/server";

export const metadata: Metadata = {
  title: "Become an ERS Runner",
  description:
    "Learn how to apply to become an ERS Runner, understand verification and see the official 80/20 revenue split.",
};

export const dynamic = "force-dynamic";

const HOW_IT_WORKS = [
  {
    step: "01",
    title: "Apply",
    description:
      "Start your Runner application with your existing ERS account.",
  },
  {
    step: "02",
    title: "Get verified",
    description:
      "ERS reviews your identity and submitted information manually.",
  },
  {
    step: "03",
    title: "Go active",
    description:
      "After approval, access the Runner workspace and become eligible for errands.",
  },
  {
    step: "04",
    title: "Earn",
    description:
      "Accept eligible errands, complete them and receive earnings through the existing ERS payment workflow.",
  },
];

const FAQS = [
  {
    question: "Who can become an ERS Runner?",
    answer:
      "People who are responsible, dependable, able to communicate clearly and committed to completing accepted errands. Applicants must also provide accurate information for review.",
  },
  {
    question: "How do Runner earnings work?",
    answer:
      "Runner earnings are based on eligible errand payments. ERS applies the official 80/20 revenue split; the example on this page is illustrative only.",
  },
  {
    question: "How much does ERS retain?",
    answer:
      "ERS retains 20% of an eligible errand payment. The Runner receives 80%.",
  },
  {
    question: "Does applying automatically make me a Runner?",
    answer:
      "No. Applying does not grant Runner privileges. Approval is required before Runner workspace access is enabled.",
  },
  {
    question: "How does verification work?",
    answer:
      "ERS manually reviews the application and supporting information. Supporting documentation may be required, and approval is subject to review.",
  },
  {
    question: "Can I use my existing ERS Customer account?",
    answer:
      "Yes. Existing Customer accounts can start the Runner application journey without losing their Customer capability.",
  },
  {
    question: "What happens after approval?",
    answer:
      "An approved Runner can access the Runner workspace and become eligible to receive errands through the existing ERS process.",
  },
];

async function getApplicationHref() {
  try {
    const supabase = await createSupabaseServerClient();
    const access = await getSignedInAccountAccess(supabase);
    return getRunnerIntroductionApplicationHref(access);
  } catch {
    return RUNNER_APPLICATION_LOGIN_PATH;
  }
}

export default async function BecomeARunnerPage() {
  const applicationHref = await getApplicationHref();

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#080d0a] text-white">
      <Navbar />

      <section className="relative isolate overflow-hidden border-b border-white/10">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_35%,_rgba(25,201,99,0.16),_transparent_42%),linear-gradient(180deg,_#080d0a_0%,_#0b120e_100%)]"
        />
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:px-8 lg:py-28">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.24em] text-[#68e992]">
              The Runner opportunity
            </p>
            <h1 className="mt-5 max-w-4xl font-display text-[clamp(3rem,9vw,7.25rem)] font-extrabold leading-[0.86] tracking-[-0.075em]">
              Your hustle.
              <span className="block text-[#19c963]">Your earnings.</span>
              <span className="block">Your move.</span>
            </h1>
            <p className="mt-7 max-w-xl text-base leading-7 text-white/65 sm:text-lg sm:leading-8">
              Turn your time, mobility and reliability into earnings. Join ERS
              as a Runner and help people and businesses get things done, one
              errand at a time.
            </p>
            <div className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link
                href={applicationHref}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#19c963] px-6 py-3 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Start Your Application <ArrowRight size={17} />
              </Link>
              <Link
                href="#how-it-works"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-white/20 px-6 py-3 text-sm font-semibold text-white transition hover:border-[#19c963]/70 hover:text-[#68e992]"
              >
                How It Works
              </Link>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-lg">
            <div
              aria-hidden="true"
              className="absolute inset-10 rounded-full bg-[#19c963]/10 blur-3xl"
            />
            <div className="relative rounded-[32px] border border-white/10 bg-[#0c150f]/90 p-6 shadow-[0_30px_100px_rgba(0,0,0,0.35)] sm:p-8">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-[0.18em] text-white/45">
                  Runner route
                </p>
                <Route size={22} className="text-[#68e992]" />
              </div>
              <div className="mt-8 space-y-5">
                {["Apply", "Verify", "Go active", "Earn"].map((label, index) => (
                  <div key={label} className="flex items-center gap-4">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#19c963]/30 bg-[#19c963]/10 text-sm font-bold text-[#68e992]">
                      {index + 1}
                    </span>
                    <div className="h-px flex-1 bg-white/10" />
                    <span className="text-sm font-semibold text-white/75">
                      {label}
                    </span>
                  </div>
                ))}
              </div>
              <p className="mt-8 border-t border-white/10 pt-5 text-sm leading-6 text-white/55">
                Application approval is required before Runner privileges are
                granted.
              </p>
            </div>
          </div>
        </div>
      </section>

      <section id="how-it-works" className="scroll-mt-24 px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
            How it works
          </p>
          <h2 className="mt-3 max-w-3xl font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-6xl">
            From application to active Runner.
          </h2>
          <div className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            {HOW_IT_WORKS.map((item) => (
              <article
                key={item.step}
                className="rounded-[24px] border border-white/10 bg-[#111a15] p-6"
              >
                <p className="text-sm font-bold text-[#68e992]">{item.step}</p>
                <h3 className="mt-7 text-xl font-bold">{item.title}</h3>
                <p className="mt-3 text-sm leading-6 text-white/55">
                  {item.description}
                </p>
              </article>
            ))}
          </div>
          <p className="mt-6 max-w-3xl text-sm leading-6 text-white/55">
            Submitting an application does not automatically grant Runner
            access. ERS must review and approve the application first.
          </p>
        </div>
      </section>

      <section className="border-y border-white/10 bg-[#0b120e] px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
          <div>
            <WalletCards className="text-[#68e992]" size={28} />
            <p className="mt-6 text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Earnings and revenue split
            </p>
            <h2 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-5xl">
              Clear share. Clear expectation.
            </h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-white/60">
              For eligible errand payments, the official ERS revenue split is
              80% to the Runner and 20% to ERS.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="rounded-[28px] border border-[#19c963]/30 bg-[#19c963]/10 p-6 sm:p-8">
              <p className="text-sm font-semibold text-white/55">Runner receives</p>
              <p className="mt-3 font-display text-5xl font-extrabold text-[#68e992]">
                80%
              </p>
              <p className="mt-4 text-sm leading-6 text-white/55">
                The Runner share of an eligible errand payment.
              </p>
            </div>
            <div className="rounded-[28px] border border-white/10 bg-[#111a15] p-6 sm:p-8">
              <p className="text-sm font-semibold text-white/55">ERS retains</p>
              <p className="mt-3 font-display text-5xl font-extrabold">20%</p>
              <p className="mt-4 text-sm leading-6 text-white/55">
                The platform share of an eligible errand payment.
              </p>
            </div>
          </div>
          <div className="lg:col-span-2 rounded-[24px] border border-white/10 bg-black/20 p-6 sm:p-8">
            <p className="text-sm font-bold text-white">Illustrative example</p>
            <p className="mt-2 text-sm leading-6 text-white/55">
              On a ₦10,000 eligible errand, the Runner receives ₦8,000 and ERS
              retains ₦2,000. This is an example only, not a guaranteed earning.
            </p>
          </div>
        </div>
      </section>

      <section className="px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <div className="mx-auto grid max-w-7xl gap-12 lg:grid-cols-2">
          <div>
            <MapPin className="text-[#68e992]" size={28} />
            <p className="mt-6 text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Eligibility
            </p>
            <h2 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.04em]">
              What makes a strong Runner?
            </h2>
            <ul className="mt-8 space-y-4">
              {[
                "Responsible and dependable",
                "Good communication skills",
                "Able to follow instructions",
                "Familiar with your operating area",
                "Committed to completing accepted errands",
                "Able to provide accurate verification information",
              ].map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-6 text-white/65">
                  <Check size={18} className="mt-1 shrink-0 text-[#68e992]" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-[28px] border border-white/10 bg-[#111a15] p-6 sm:p-8">
            <ShieldCheck className="text-[#68e992]" size={28} />
            <p className="mt-6 text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
              Requirements and verification
            </p>
            <h2 className="mt-3 text-2xl font-bold">
              Accurate information. Manual review.
            </h2>
            <p className="mt-4 text-sm leading-6 text-white/60">
              Applications include identity and information verification.
              Supporting documentation may be required, and every application
              is subject to manual ERS review.
            </p>
            <ul className="mt-6 space-y-3 text-sm leading-6 text-white/60">
              <li>• Provide accurate, current information.</li>
              <li>• Be ready to supply supporting documentation when requested.</li>
              <li>• Approval is required before Runner privileges are granted.</li>
            </ul>
            <p className="mt-6 rounded-2xl border border-white/10 bg-black/20 p-4 text-xs leading-5 text-white/45">
              This introduction page does not collect identity documents or
              submit a verification application.
            </p>
          </div>
        </div>
      </section>

      <section className="border-y border-white/10 bg-[#0b120e] px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <div className="mx-auto max-w-4xl">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
            FAQ
          </p>
          <h2 className="mt-3 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-5xl">
            Questions before you apply.
          </h2>
          <div className="mt-10 divide-y divide-white/10 border-y border-white/10">
            {FAQS.map((faq) => (
              <details key={faq.question} className="group">
                <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-6 py-5 text-left text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-[#19c963]">
                  {faq.question}
                  <span
                    aria-hidden="true"
                    className="text-xl text-[#68e992] transition group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="max-w-3xl pb-6 text-sm leading-6 text-white/55">
                  {faq.answer}
                </p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="px-4 py-20 sm:px-6 sm:py-28 lg:px-8">
        <div className="mx-auto max-w-5xl rounded-[32px] border border-[#19c963]/25 bg-[#19c963]/[0.07] px-6 py-12 text-center sm:px-10 sm:py-16">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Start your journey
          </p>
          <h2 className="mt-4 font-display text-4xl font-extrabold tracking-[-0.04em] sm:text-6xl">
            Ready to Move With ERS?
          </h2>
          <p className="mt-5 text-base leading-7 text-white/60">
            Take the first step towards becoming an ERS Runner.
          </p>
          <Link
            href={applicationHref}
            className="mt-8 inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#19c963] px-6 py-3 text-sm font-bold text-[#07110b] transition hover:bg-[#42df7d]"
          >
            Start Your Application <ArrowRight size={17} />
          </Link>
        </div>
      </section>

      <Footer />
    </main>
  );
}
