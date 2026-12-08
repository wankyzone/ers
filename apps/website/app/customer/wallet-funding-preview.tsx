"use client";

import { useState, type FormEvent } from "react";
import {
  validateFundingPreviewAmount,
  WALLET_FUNDING_FEEDBACK_EXAMPLES,
  type FundingPreviewStatus,
} from "../../lib/customer-dashboard-data";

export default function WalletFundingPreview() {
  const [amount, setAmount] = useState("");
  const [message, setMessage] = useState("");
  const [selectedExample, setSelectedExample] =
    useState<FundingPreviewStatus | null>(null);

  const previewFunding = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSelectedExample(null);
    if (!validateFundingPreviewAmount(amount)) {
      setMessage("Enter a positive whole-number NGN amount to preview.");
      return;
    }
    setMessage(
      "Funding is not connected in this preview. No payment was initialized.",
    );
  };

  const selectedFeedback = WALLET_FUNDING_FEEDBACK_EXAMPLES.find(
    ({ status }) => status === selectedExample,
  );

  return (
    <section
      aria-labelledby="wallet-funding-heading"
      className="mt-6 rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
    >
      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
        Preview only
      </p>
      <h2 id="wallet-funding-heading" className="mt-2 text-xl font-bold">
        Funding interface
      </h2>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-white/55">
        Explore the funding feedback UI. This form does not contact a payment
        provider, create a transaction, or change a balance.
      </p>

      <form onSubmit={previewFunding} className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="w-full sm:max-w-xs">
          <label
            htmlFor="wallet-funding-amount"
            className="text-sm font-semibold text-white/85"
          >
            Amount to preview (NGN)
          </label>
          <input
            id="wallet-funding-amount"
            type="number"
            inputMode="numeric"
            min="1"
            step="1"
            value={amount}
            onChange={(event) => {
              setAmount(event.target.value);
              setMessage("");
            }}
            className="mt-2 min-h-12 w-full rounded-xl border border-white/15 bg-[#111a15] px-4 py-3 text-base text-white focus:border-[#19c963] focus:outline-none focus:ring-2 focus:ring-[#19c963]/30"
          />
        </div>
        <button
          type="submit"
          className="min-h-12 rounded-full border border-[#68e992]/40 px-5 text-sm font-bold text-[#a5f2bd] transition hover:bg-[#19c963]/10"
        >
          Preview funding message
        </button>
      </form>

      {message && (
        <p
          role={validateFundingPreviewAmount(amount) ? "status" : "alert"}
          className={`mt-4 rounded-xl border px-4 py-3 text-sm ${
            validateFundingPreviewAmount(amount)
              ? "border-[#68e992]/20 bg-[#19c963]/[0.06] text-[#a5f2bd]"
              : "border-red-300/20 bg-red-300/5 text-red-100"
          }`}
        >
          {message}
        </p>
      )}

      <div className="mt-6">
        <p className="text-sm font-semibold text-white/80">
          Example transaction feedback · sample states
        </p>
        <div
          role="group"
          aria-label="Preview funding transaction feedback"
          className="mt-3 flex flex-wrap gap-2"
        >
          {WALLET_FUNDING_FEEDBACK_EXAMPLES.map(({ status, label }) => (
            <button
              key={status}
              type="button"
              aria-pressed={selectedExample === status}
              onClick={() => {
                setSelectedExample(status);
                setMessage("");
              }}
              className={`min-h-10 rounded-full border px-4 text-xs font-semibold transition ${
                selectedExample === status
                  ? "border-[#68e992]/50 bg-[#19c963]/10 text-[#a5f2bd]"
                  : "border-white/15 text-white/65 hover:border-[#68e992]/40"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {selectedFeedback && (
          <p
            role="status"
            className="mt-3 rounded-xl border border-white/10 bg-black/10 px-4 py-3 text-sm text-white/70"
          >
            {selectedFeedback.message}
          </p>
        )}
      </div>
    </section>
  );
}
