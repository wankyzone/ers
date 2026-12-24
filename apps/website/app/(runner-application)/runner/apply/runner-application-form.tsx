"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import CustomerSignOut from "../../../customer/sign-out";
import { getSupabaseBrowserClient } from "../../../../lib/supabase/browser";
import { uploadRunnerApplicationDocuments } from "../../../../lib/runner-application-upload";
import {
  getRunnerApplicationView,
  submitRunnerApplicationAndUpload,
  validateRunnerApplicationDraft,
  type RunnerApplicationDraft,
  type RunnerApplicationStatus,
} from "../../../../lib/runner-application-state";

const FIELD_CLASS =
  "mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-[#0b120e] px-4 py-3 text-white outline-none transition placeholder:text-white/30 focus:border-[#68e992] focus:ring-2 focus:ring-[#19c963]/25";
const FILE_FIELDS = [
  { key: "nin", label: "National identity document" },
  { key: "proofOfAddress", label: "Proof of address" },
  { key: "selfie", label: "Selfie" },
] as const;
const STEPS = [
  "Personal information",
  "Identity verification",
  "Bank details",
  "Supporting documents",
  "Review and submit",
];
const ACCEPTED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);
const MAX_FILE_SIZE = 5 * 1024 * 1024;

type DocumentField = (typeof FILE_FIELDS)[number]["key"];

function messageFromResponse(body: unknown, fallback: string) {
  if (
    body &&
    typeof body === "object" &&
    "message" in body &&
    typeof body.message === "string"
  ) {
    return body.message;
  }
  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return fallback;
}

async function readJsonResponse(response: Response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function requestApplicationStatus(): Promise<RunnerApplicationStatus> {
  const response = await fetch("/api/runner-application/status", {
    cache: "no-store",
  });
  const body = await readJsonResponse(response);
  if (!response.ok) {
    throw new Error(
      messageFromResponse(body, "Unable to load your application status."),
    );
  }
  if (
    !body ||
    typeof body !== "object" ||
    !("status" in body) ||
    !("capabilities" in body)
  ) {
    throw new Error("The application status response was incomplete.");
  }
  return body as RunnerApplicationStatus;
}

function ApplicationField({
  id,
  label,
  value,
  onChange,
  type = "text",
  inputMode,
  autoComplete,
  maxLength,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  inputMode?: "text" | "numeric" | "tel";
  autoComplete?: string;
  maxLength?: number;
}) {
  return (
    <div>
      <label htmlFor={id} className="text-sm font-semibold text-white/85">
        {label}
      </label>
      <input
        id={id}
        name={id}
        type={type}
        inputMode={inputMode}
        autoComplete={autoComplete}
        maxLength={maxLength}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD_CLASS}
      />
    </div>
  );
}

function SectionCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-3xl border border-white/10 bg-[#111a15] p-5 sm:p-8">
      <h2 className="text-xl font-bold text-white">{title}</h2>
      <p className="mt-2 text-sm leading-6 text-white/55">{description}</p>
      <div className="mt-6 space-y-5">{children}</div>
    </section>
  );
}

export default function RunnerApplicationForm({
  initialName,
  runnerCapabilityUnavailable,
  apiOrigin,
}: {
  initialName: string;
  runnerCapabilityUnavailable: boolean;
  apiOrigin: string | null;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState<RunnerApplicationDraft>({
    full_name: initialName,
    phone: "",
    bvn: "",
    nin: "",
    account_number: "",
    account_name: initialName,
  });
  const [documents, setDocuments] = useState<Partial<Record<DocumentField, File>>>({});
  const [application, setApplication] = useState<RunnerApplicationStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const loadStatus = useCallback(async () => {
    setLoadingStatus(true);
    setError("");
    try {
      const status = await requestApplicationStatus();
      setApplication(status);
      if (status.capabilities.runner) {
        router.replace("/runner");
      }
      return true;
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Unable to load your application status.",
      );
      return false;
    } finally {
      setLoadingStatus(false);
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    requestApplicationStatus()
      .then((status) => {
        if (!active) return;
        setApplication(status);
        if (status.capabilities.runner) {
          router.replace("/runner");
        }
      })
      .catch((requestError: unknown) => {
        if (!active) return;
        setError(
          requestError instanceof Error
            ? requestError.message
            : "Unable to load your application status.",
        );
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });
    return () => {
      active = false;
    };
  }, [router]);

  const applicationView = getRunnerApplicationView(application);
  const draftError = useMemo(
    () => validateRunnerApplicationDraft(draft),
    [draft],
  );
  const selectedDocuments = FILE_FIELDS.filter(({ key }) => documents[key]);
  const hasDocuments = selectedDocuments.length > 0;

  const updateDraft = (field: keyof RunnerApplicationDraft, value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setError("");
  };

  const selectDocument = (field: DocumentField, file?: File) => {
    setError("");
    if (!file) {
      setDocuments((current) => {
        const next = { ...current };
        delete next[field];
        return next;
      });
      return;
    }
    if (!ACCEPTED_TYPES.has(file.type)) {
      setError("Choose a PDF, JPEG, PNG, or WebP document.");
      return;
    }
    if (file.size > MAX_FILE_SIZE) {
      setError("Each document must be 5 MB or smaller.");
      return;
    }
    setDocuments((current) => ({ ...current, [field]: file }));
  };

  const uploadDocuments = async () => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      throw new Error("Document upload is temporarily unavailable.");
    }
    await uploadRunnerApplicationDocuments(documents, {
      apiOrigin,
      getAccessToken: async () => {
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) return null;
        return data.session?.access_token ?? null;
      },
    });
  };

  const submitApplication = async () => {
    if (draftError) {
      setError(draftError);
      return;
    }
    if (!hasDocuments) {
      setError("Select at least one supporting document before submitting.");
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");
    let submitted = false;
    try {
      const workflow = await submitRunnerApplicationAndUpload(
        async () => {
          const response = await fetch("/api/runner-application/submit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              full_name: draft.full_name.trim(),
              phone: draft.phone.trim(),
              bvn: draft.bvn.trim(),
              bank_code: draft.nin.trim(),
              account_number: draft.account_number.trim(),
              account_name: draft.account_name.trim(),
            }),
          });
          const body = await readJsonResponse(response);
          if (!response.ok) {
            throw new Error(
              messageFromResponse(body, "Unable to submit your application."),
            );
          }
          submitted = true;
        },
        uploadDocuments,
      );
      if (workflow.status === "documents_pending") {
        setApplication({
          status: "pending",
          has_documents: false,
          capabilities: { customer: true, runner: false },
        });
        setError(
          `Your application was saved, but documents were not uploaded: ${workflow.message} Retry the upload below; do not submit your identity details again.`,
        );
        return;
      }

      setApplication({
        status: "pending",
        has_documents: false,
        capabilities: { customer: true, runner: false },
      });

      setApplication((current) =>
        current?.status === "pending"
          ? { ...current, has_documents: true }
          : current,
      );
      const refreshed = await loadStatus();
      if (refreshed) {
        setNotice("Your application and supporting documents are submitted for review.");
      } else {
        setNotice("Your documents were uploaded. The latest status could not be refreshed; check again shortly.");
      }
    } catch (requestError) {
      const originalMessage =
        requestError instanceof Error
          ? requestError.message
          : "Unable to submit your application.";
      if (!submitted) {
        const refreshed = await loadStatus();
        if (!refreshed) setError(originalMessage);
      }
    } finally {
      setBusy(false);
    }
  };

  const retryDocumentUpload = async () => {
    if (!hasDocuments) {
      setError("Select at least one supporting document.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await uploadDocuments();
      setApplication((current) =>
        current?.status === "pending"
          ? { ...current, has_documents: true }
          : current,
      );
      const refreshed = await loadStatus();
      if (!refreshed) {
        setNotice(
          "Your documents were uploaded. The latest status could not be refreshed; check again shortly.",
        );
      }
      if (refreshed) {
        setNotice("Your documents are attached. The application remains under review.");
      }
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Document upload failed. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const setDigitField = (
    field: "bvn" | "nin" | "account_number",
    value: string,
    maxLength: number,
  ) => updateDraft(field, value.replace(/\D/g, "").slice(0, maxLength));

  return (
    <main className="min-h-screen bg-[#080d0a] px-4 py-8 text-white sm:px-6 sm:py-12">
      <div className="mx-auto max-w-3xl">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <Link
            href="/"
            className="text-sm font-extrabold uppercase tracking-[0.2em] text-[#68e992]"
          >
            ERS
          </Link>
          <div className="flex items-center gap-2">
            <Link
              href="/customer"
              className="min-h-11 rounded-full border border-white/15 px-5 py-3 text-sm font-semibold text-white/75 hover:border-[#68e992]/50 hover:text-white"
            >
              Customer workspace
            </Link>
            <CustomerSignOut />
          </div>
        </header>

        <section className="mt-8 rounded-[28px] border border-white/10 bg-[#111a15] p-6 sm:p-9">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            ERS Runner Application
          </p>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Apply to become a Runner
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-6 text-white/60 sm:text-base">
            Your existing Customer account stays active. Runner access is only
            enabled after administrator review and approval.
          </p>

          {runnerCapabilityUnavailable && (
            <p
              role="status"
              className="mt-5 rounded-2xl border border-amber-300/25 bg-amber-300/[0.07] px-4 py-3 text-sm leading-6 text-amber-100"
            >
              Runner access could not be verified right now. Your Customer
              workspace remains available, but this application will not grant
              Runner access.
            </p>
          )}

          {loadingStatus ? (
            <p role="status" className="mt-8 text-sm text-white/60">
              Loading your application status…
            </p>
          ) : error && !application ? (
            <div className="mt-8 rounded-2xl border border-white/10 bg-black/10 p-5">
              <p role="alert" className="text-sm text-red-200">{error}</p>
              <button
                type="button"
                onClick={() => void loadStatus()}
                className="mt-4 min-h-11 rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b]"
              >
                Retry status check
              </button>
            </div>
          ) : (
            <div className="mt-8">
              {applicationView === "form" && (
                <>
                  <ol
                    aria-label="Application steps"
                    className="grid grid-cols-2 gap-2 sm:grid-cols-5"
                  >
                    {STEPS.map((label, index) => (
                      <li
                        key={label}
                        aria-current={step === index ? "step" : undefined}
                        className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                          step === index
                            ? "border-[#68e992]/60 bg-[#19c963]/10 text-[#a5f2bd]"
                            : "border-white/10 text-white/45"
                        }`}
                      >
                        <span className="mr-1">{index + 1}.</span>{label}
                      </li>
                    ))}
                  </ol>
                  <div className="mt-5">
                    {step === 0 && (
                      <SectionCard
                        title="Personal information"
                        description="Enter the contact details associated with your Runner application."
                      >
                        <ApplicationField
                          id="runner-full-name"
                          label="Full name"
                          value={draft.full_name}
                          onChange={(value) => updateDraft("full_name", value)}
                          autoComplete="name"
                        />
                        <ApplicationField
                          id="runner-phone"
                          label="Phone number"
                          value={draft.phone}
                          onChange={(value) => updateDraft("phone", value)}
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                        />
                      </SectionCard>
                    )}
                    {step === 1 && (
                      <SectionCard
                        title="Identity verification"
                        description="Your identity numbers are sent securely to the existing verification service and are never placed in a URL."
                      >
                        <ApplicationField
                          id="runner-bvn"
                          label="BVN (11 digits)"
                          value={draft.bvn}
                          onChange={(value) => setDigitField("bvn", value, 11)}
                          inputMode="numeric"
                          maxLength={11}
                        />
                        <ApplicationField
                          id="runner-nin"
                          label="NIN (11 digits)"
                          value={draft.nin}
                          onChange={(value) => setDigitField("nin", value, 11)}
                          inputMode="numeric"
                          maxLength={11}
                        />
                      </SectionCard>
                    )}
                    {step === 2 && (
                      <SectionCard
                        title="Bank and account details"
                        description="Provide the account details that administrators will review with your application."
                      >
                        <ApplicationField
                          id="runner-account-number"
                          label="Account number (10 digits)"
                          value={draft.account_number}
                          onChange={(value) =>
                            setDigitField("account_number", value, 10)
                          }
                          inputMode="numeric"
                          maxLength={10}
                          autoComplete="off"
                        />
                        <ApplicationField
                          id="runner-account-name"
                          label="Account holder name"
                          value={draft.account_name}
                          onChange={(value) => updateDraft("account_name", value)}
                          autoComplete="name"
                        />
                      </SectionCard>
                    )}
                    {step === 3 && (
                      <SectionCard
                        title="Supporting documents"
                        description="Upload at least one clear identity, address, or selfie document. Accepted formats: PDF, JPEG, PNG, or WebP, up to 5 MB each."
                      >
                        {FILE_FIELDS.map(({ key, label }) => (
                          <div key={key}>
                            <label
                              htmlFor={`runner-document-${key}`}
                              className="text-sm font-semibold text-white/85"
                            >
                              {label}
                            </label>
                            <input
                              id={`runner-document-${key}`}
                              type="file"
                              accept="image/jpeg,image/png,image/webp,application/pdf"
                              onChange={(event) =>
                                selectDocument(key, event.target.files?.[0])
                              }
                              className={`${FIELD_CLASS} file:mr-3 file:rounded-full file:border-0 file:bg-[#19c963] file:px-4 file:py-2 file:text-sm file:font-bold file:text-[#07110b]`}
                            />
                            {documents[key] && (
                              <p className="mt-2 text-xs text-white/50">
                                Selected: {documents[key]?.name}
                              </p>
                            )}
                          </div>
                        ))}
                        <p className="text-xs leading-5 text-white/45">
                          Documents are uploaded to the existing private Runner
                          verification storage. They are not made public.
                        </p>
                      </SectionCard>
                    )}
                    {step === 4 && (
                      <SectionCard
                        title="Review and submit"
                        description="Check your details before sending them for administrator review."
                      >
                        <dl className="grid gap-4 text-sm sm:grid-cols-2">
                          <ReviewItem label="Full name" value={draft.full_name} />
                          <ReviewItem label="Phone" value={draft.phone} />
                          <ReviewItem
                            label="BVN"
                            value={`•••••••${draft.bvn.slice(-4)}`}
                          />
                          <ReviewItem
                            label="NIN"
                            value={`•••••••${draft.nin.slice(-4)}`}
                          />
                          <ReviewItem
                            label="Account number"
                            value={`••••••${draft.account_number.slice(-4)}`}
                          />
                          <ReviewItem label="Account holder" value={draft.account_name} />
                          <ReviewItem
                            label="Supporting documents"
                            value={
                              selectedDocuments.map(({ label }) => label).join(", ") ||
                              "None selected"
                            }
                          />
                        </dl>
                        <p className="rounded-xl border border-white/10 bg-black/10 p-4 text-xs leading-5 text-white/50">
                          By submitting, you confirm that the information is
                          accurate. Your Customer access remains unchanged while
                          your Runner application is reviewed.
                        </p>
                      </SectionCard>
                    )}
                  </div>
                  {error && <p role="alert" className="mt-4 text-sm text-red-200">{error}</p>}
                  {notice && <p role="status" className="mt-4 text-sm text-[#a5f2bd]">{notice}</p>}
                  <div className="mt-5 flex flex-wrap justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setStep((current) => Math.max(0, current - 1))}
                      disabled={step === 0 || busy}
                      className="min-h-12 rounded-full border border-white/15 px-5 text-sm font-semibold text-white/75 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      Back
                    </button>
                    {step < STEPS.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => {
                          const validation = validateRunnerApplicationDraft(draft);
                          if (step === 0 && validation?.includes("Full name")) {
                            setError(validation);
                            return;
                          }
                          if (step === 0 && validation?.includes("phone")) {
                            setError(validation);
                            return;
                          }
                          if (step === 1 && (validation?.includes("BVN") || validation?.includes("NIN"))) {
                            setError(validation);
                            return;
                          }
                          if (step === 2 && (validation?.includes("Account"))) {
                            setError(validation);
                            return;
                          }
                          if (step === 3 && !hasDocuments) {
                            setError("Select at least one supporting document.");
                            return;
                          }
                          setError("");
                          setStep((current) => Math.min(STEPS.length - 1, current + 1));
                        }}
                        className="min-h-12 rounded-full bg-[#19c963] px-6 text-sm font-bold text-[#07110b] hover:bg-[#42df7d]"
                      >
                        Continue
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void submitApplication()}
                        disabled={busy || Boolean(draftError) || !hasDocuments}
                        className="min-h-12 rounded-full bg-[#19c963] px-6 text-sm font-bold text-[#07110b] hover:bg-[#42df7d] disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy ? "Submitting…" : "Submit for review"}
                      </button>
                    )}
                  </div>
                </>
              )}

              {applicationView === "document-recovery" && (
                <SectionCard
                  title="Resume document upload"
                  description="Your application details are already saved. Add at least one supporting document; you do not need to submit your identity details again."
                >
                  {FILE_FIELDS.map(({ key, label }) => (
                    <div key={key}>
                      <label
                        htmlFor={`recovery-document-${key}`}
                        className="text-sm font-semibold text-white/85"
                      >
                        {label}
                      </label>
                      <input
                        id={`recovery-document-${key}`}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,application/pdf"
                        onChange={(event) =>
                          selectDocument(key, event.target.files?.[0])
                        }
                        className={`${FIELD_CLASS} file:mr-3 file:rounded-full file:border-0 file:bg-[#19c963] file:px-4 file:py-2 file:text-sm file:font-bold file:text-[#07110b]`}
                      />
                      {documents[key] && (
                        <p className="mt-2 text-xs text-white/50">
                          Selected: {documents[key]?.name}
                        </p>
                      )}
                    </div>
                  ))}
                  {error && <p role="alert" className="text-sm text-red-200">{error}</p>}
                  {notice && <p role="status" className="text-sm text-[#a5f2bd]">{notice}</p>}
                  <button
                    type="button"
                    onClick={() => void retryDocumentUpload()}
                    disabled={busy || !hasDocuments}
                    className="min-h-12 rounded-full bg-[#19c963] px-6 text-sm font-bold text-[#07110b] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {busy ? "Uploading…" : "Retry document upload"}
                  </button>
                </SectionCard>
              )}

              {applicationView === "pending-review" && (
                <StatusCard
                  title="Application under review"
                  text="Your application and supporting documents have been received. Your Customer workspace remains active while an administrator reviews your application."
                />
              )}
              {applicationView === "rejected" && (
                <StatusCard
                  title="Application requires support"
                  text={
                    application?.rejection_reason
                      ? `This application was not approved: ${application.rejection_reason} Rejected applications cannot be resubmitted here. Contact ERS Support for next steps.`
                      : "This application was not approved. Rejected applications cannot be resubmitted here. Contact ERS Support for next steps."
                  }
                />
              )}
              {applicationView === "approved-awaiting-access" && (
                <StatusCard
                  title="Approval recorded"
                  text="Your application is approved, but Runner access is not yet available to this session. Your Customer account remains active. Refresh the status shortly or contact ERS Support if this continues."
                />
              )}
              {applicationView === "approved" && (
                <StatusCard
                  title="Runner access approved"
                  text="Your Runner capability is active. Opening the Runner workspace…"
                />
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function ReviewItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/10 p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-white/45">
        {label}
      </dt>
      <dd className="mt-2 break-words font-medium text-white/85">{value}</dd>
    </div>
  );
}

function StatusCard({ title, text }: { title: string; text: string }) {
  return (
    <section className="rounded-3xl border border-[#68e992]/20 bg-[#19c963]/[0.06] p-6 sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Application status
      </p>
      <h2 className="mt-3 text-2xl font-bold text-white">{title}</h2>
      <p className="mt-3 text-sm leading-6 text-white/65">{text}</p>
      <Link
        href="/customer"
        className="mt-6 inline-flex min-h-11 items-center rounded-full bg-[#19c963] px-5 text-sm font-bold text-[#07110b]"
      >
        Return to Customer workspace
      </Link>
    </section>
  );
}
