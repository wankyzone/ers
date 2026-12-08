import {
  RUNNER_EARNINGS_OVERVIEW_FIXTURE,
  RUNNER_TRANSACTIONS_FIXTURE,
  RUNNER_WALLET_FIXTURE,
  formatNairaAmount,
} from "../../../lib/runner-dashboard-data";
import RunnerPageHeader from "../page-header";
import RunnerPreviewNotice from "../preview-notice";
import RunnerTransactionHistory from "../transaction-history";

export default function RunnerEarningsPage() {
  return (
    <main className="mx-auto max-w-7xl px-4 pb-14 pt-8 sm:px-6 sm:pb-20 sm:pt-10">
      <RunnerPageHeader
        title="Earnings and transactions"
        description="Review illustrative earnings and transaction examples without initiating payouts or transfers."
      />
      <RunnerPreviewNotice>
        Earnings, wallet and transaction figures are sample data. No payment,
        payout, or wallet operation is available here.
      </RunnerPreviewNotice>

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="runner-earnings-overview-heading"
          className="rounded-3xl border border-[#19c963]/20 bg-gradient-to-br from-[#11271a] via-[#111a15] to-[#111a15] p-6 sm:p-8"
        >
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Earnings overview · sample
          </p>
          <h2
            id="runner-earnings-overview-heading"
            className="mt-2 text-xl font-bold text-white"
          >
            Illustrative earnings
          </h2>
          <p className="mt-5 text-3xl font-extrabold text-white">
            {formatNairaAmount(RUNNER_EARNINGS_OVERVIEW_FIXTURE.sampleAmountNgn)}
          </p>
          <p className="mt-1 text-sm text-white/55">
            {RUNNER_EARNINGS_OVERVIEW_FIXTURE.periodLabel}
          </p>
          <p className="mt-4 text-xs leading-5 text-white/45">
            {RUNNER_EARNINGS_OVERVIEW_FIXTURE.note}
          </p>
        </section>

        <section
          aria-labelledby="runner-wallet-heading"
          className="rounded-3xl border border-white/10 bg-[#111a15] p-6 sm:p-8"
        >
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Runner wallet · sample
          </p>
          <h2 id="runner-wallet-heading" className="mt-2 text-xl font-bold">
            Illustrative wallet balance
          </h2>
          <p className="mt-5 text-3xl font-extrabold text-white">
            {formatNairaAmount(RUNNER_WALLET_FIXTURE.sampleBalanceNgn)}
          </p>
          <p className="mt-3 text-xs leading-5 text-white/45">
            {RUNNER_WALLET_FIXTURE.note} Payouts and transfers are not enabled
            in this preview.
          </p>
        </section>
      </div>

      <div className="mt-7">
        <RunnerTransactionHistory transactions={RUNNER_TRANSACTIONS_FIXTURE} />
      </div>
    </main>
  );
}
