import {
  formatNairaAmount,
  type CustomerDashboardState,
  type CustomerWalletSummary,
} from "../../lib/customer-dashboard-data";

export default function WalletSummary({
  state,
}: {
  state: CustomerDashboardState<CustomerWalletSummary>;
}) {
  return (
    <section
      id="wallet"
      aria-labelledby="wallet-heading"
      className="scroll-mt-24 overflow-hidden rounded-3xl border border-[#19c963]/20 bg-gradient-to-br from-[#11271a] via-[#111a15] to-[#111a15] p-6 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#68e992]">
            Wallet overview
          </p>
          <h2 id="wallet-heading" className="mt-2 text-xl font-bold text-white">
            Your wallet
          </h2>
        </div>
        <span className="rounded-full border border-[#68e992]/20 bg-[#19c963]/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.12em] text-[#a5f2bd]">
          Sample
        </span>
      </div>

      {state.status === "loading" && (
        <div role="status" aria-busy="true" className="mt-7 space-y-4">
          <span className="sr-only">Loading wallet summary</span>
          <div className="h-10 w-44 animate-pulse rounded-lg bg-white/10" />
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div className="h-20 animate-pulse rounded-2xl bg-white/5" />
            <div className="h-20 animate-pulse rounded-2xl bg-white/5" />
            <div className="col-span-2 h-20 animate-pulse rounded-2xl bg-white/5 sm:col-span-1" />
          </div>
        </div>
      )}

      {state.status === "empty" && (
        <p className="mt-6 rounded-2xl border border-white/10 bg-black/10 p-4 text-sm text-white/60">
          Wallet details will appear here when they are available.
        </p>
      )}

      {state.status === "error" && (
        <p role="alert" className="mt-6 rounded-2xl border border-red-300/20 bg-red-300/5 p-4 text-sm text-red-100">
          {state.message}
        </p>
      )}

      {state.status === "ready" && (
        <>
          <p className="mt-7 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
            {formatNairaAmount(state.data.availableBalanceNgn)}
          </p>
          <p className="mt-1 text-sm text-white/55">Available balance · sample</p>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <BalanceDetail
              label="Pending"
              amount={state.data.pendingNgn}
            />
            <BalanceDetail
              label="In escrow"
              amount={state.data.inEscrowNgn}
            />
            <p className="col-span-2 self-center text-xs leading-5 text-white/45 sm:col-span-1">
              These figures are illustrative and are not connected to your account.
            </p>
          </div>
        </>
      )}
    </section>
  );
}

function BalanceDetail({ label, amount }: { label: string; amount: number }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/10 p-4">
      <p className="text-xs font-medium text-white/50">{label}</p>
      <p className="mt-2 text-lg font-bold text-white">
        {formatNairaAmount(amount)}
      </p>
    </div>
  );
}
