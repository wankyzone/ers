# ERS Financial Database Permission Dependency Audit

## Scope and method

This is a source-code dependency review of the current monorepo working tree. No
production connection was made and no SQL was executed. It describes privileges
the inspected code requests or appears to need; it does not assert which grants,
policies, function owners, or RLS flags currently exist in production.

The worktree already contained numerous unrelated modifications before this
report was created, including changes to `services/api/app.js`,
`services/api/routes/errands.js`, `services/api/routes/paystack.js`,
`services/api/modules/protect/*`, and the website authentication and errand
submission files. This report reflects those files as inspected. No pre-existing
changes were altered.

## 1. Database clients and effective request roles

| Component | Client configuration | Database role / identity used |
|---|---|---|
| Express API | [`services/api/supabase.js`](services/api/supabase.js) creates one `@supabase/supabase-js` client from `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; all inspected API services/routes import this singleton. | PostgREST requests use the service-role credential. A caller's Bearer token is separately validated, but is not passed as the API database client's authorization identity. |
| Express authentication | [`services/api/modules/protect/authService.js`](services/api/modules/protect/authService.js) calls `supabase.auth.getUser(token)` and selects the corresponding `profiles` row (and, conditionally, `runners`/`kyc_profiles`) using the same service client. [`authenticate.js`](services/api/modules/protect/authenticate.js) attaches the verified identity/capabilities to `req.user`; `authorize.js` checks role/capability. | Auth service verifies a user's token, while subsequent table and RPC requests still run as service role. |
| Website browser / server / proxy | [`apps/website/lib/supabase.ts`](apps/website/lib/supabase.ts), [`lib/supabase/browser.ts`](apps/website/lib/supabase/browser.ts), [`lib/supabase/server.ts`](apps/website/lib/supabase/server.ts), and [`proxy.ts`](apps/website/proxy.ts) use the public/anon key. Server and proxy clients carry session cookies. | Anonymous requests use `anon`; authenticated requests carry the user's session and run as `authenticated`. |
| Website financial path | [`apps/website/lib/customer-errand-submission.ts`](apps/website/lib/customer-errand-submission.ts) validates the customer payload and forwards the user's access token to the Express API. | Supabase Auth/session work in the website uses its public-key client; the downstream financial RPC call uses Express's service-role client. |

Repository search found no website `.from('wallets')`, `.from('transactions')`,
or `.from('errands')` calls. Website identity/access code does read `profiles`
and calls the non-financial `current_user_has_approved_runner_capability()`
helper; that helper is not a financial-table permission dependency.

## 2. Table-by-table permission dependency matrix

“Direct” means a Supabase table query made by the application. RPC body reads
and writes are listed separately because they execute inside PostgreSQL function
context, not as the caller's direct table operation.

| Table | Direct application operations | Component / purpose | Request role | RPC-body operations |
|---|---|---|---|---|
| `public.wallets` | `SELECT` by `user_id` | API `GET /wallet`, `GET /errands/wallet`; filter to the authenticated user | `service_role` | Errand creation/release and Paystack credit functions read/write/lock wallets as their function owner in `SECURITY DEFINER` context. |
| | `SELECT` | Paystack `transfer.failed` handling looks up the user wallet, then returns `501` without mutation; dashboard wallet-balance aggregate; admin client listing wallet balances | `service_role` | |
| | `INSERT`, `UPDATE`, `DELETE` | No runtime direct table operation found. Test setup/cleanup does directly insert/delete wallet rows using the test admin client; not a production feature dependency. | Tests: `service_role`-credentialed admin client | |
| `public.transactions` | `SELECT` | API customer transaction list and analytics; Paystack verification and webhook lookups; webhook transfer-status lookups | `service_role` | `create_errand_atomic` checks idempotency and inserts `escrow_lock`; `release_escrow_atomic` checks/inserts release ledger; `credit_paystack_wallet_atomic` locks/validates and completes deposit transactions. |
| | `INSERT` | Paystack initialization creates a pending deposit ledger row before calling the provider | `service_role` | |
| | `UPDATE` | Failed Paystack initialization marks a pending transaction failed; successful transfer webhook marks a pending withdrawal completed | `service_role` | |
| | `DELETE` | No runtime direct operation found. Integration-test cleanup deletes fixture ledger rows using the test admin client. | Tests: `service_role`-credentialed admin client | |
| `public.errands` | `SELECT` | API errand list (customer/runner filters); dispute ownership/state lookup; socket tracking lookup; escrow scheduler lookup; dashboard/analytics aggregates; admin errand list/detail and client-activity aggregates | `service_role` | `create_errand_atomic` inserts; `accept_errand_atomic` assigns/accepts; `complete_errand_atomic` completes; `release_escrow_atomic` confirms/releases. These run as function owner in `SECURITY DEFINER` context. |
| | `UPDATE` of `escrow_status` only | Dispute endpoint sets `escrow_status = 'under_review'` after checking requester is the errand's client or assigned runner and escrow is not already released | `service_role` | Other lifecycle fields are changed by the RPCs above. |
| | `INSERT`, `DELETE` | No runtime direct operation found. Tests delete fixtures using the test admin client; SQL-based integration tests insert fixtures through a test database connection. | Tests: admin client / test-only DB connection; no production role inferred | |

The Paystack transfer-failure path performs a transaction lookup and wallet
lookup but explicitly does not refund or update either table; it returns
`TRANSFER_FAILURE_NOT_ATOMIC` with HTTP 501.

### Direct query details

- [`services/api/app.js`](services/api/app.js): `SELECT wallets` for the
  authenticated user's wallet; `SELECT errands` by ID for socket ownership/
  tracking.
- [`services/api/routes/errands.js`](services/api/routes/errands.js):
  `SELECT errands` for the filtered customer/runner list; `SELECT transactions`
  for per-user transaction list/analytics; `SELECT` then `UPDATE errands` for
  dispute; `SELECT wallets` for wallet response.
- [`services/api/routes/paystack.js`](services/api/routes/paystack.js):
  `INSERT transactions` pending deposit; `UPDATE transactions.status` on failed
  initialization; `SELECT transactions` for verification and transfer webhooks;
  `UPDATE transactions.status` on successful transfer; `SELECT wallets` in the
  unsupported transfer-failure path.
- [`services/api/jobs/escrow.js`](services/api/jobs/escrow.js): `SELECT errands`
  for overdue escrow candidates.
- [`services/api/services/dashboardService.js`](services/api/services/dashboardService.js):
  `SELECT errands` and `SELECT wallets` for aggregates.
- [`services/api/services/analyticsService.js`](services/api/services/analyticsService.js):
  `SELECT errands` for revenue/status trends.
- [`services/api/services/adminErrandManagementService.js`](services/api/services/adminErrandManagementService.js):
  `SELECT errands` for admin list/detail.
- [`services/api/services/clientManagementService.js`](services/api/services/clientManagementService.js):
  `SELECT wallets` and `SELECT errands` for admin client aggregates/activity.
- [`services/api/services/fraudGuard.js`](services/api/services/fraudGuard.js)
  defines `SELECT transactions` checks for withdrawal limits/velocity. Search
  found no caller of `checkWithdrawalLimits()` in `services/api`; do not treat it
  as a currently active runtime dependency unless an external/dynamic caller is
  introduced.
- [`services/api/tests/auth.e2e.test.js`](services/api/tests/auth.e2e.test.js)
  uses direct admin-client wallet fixture writes and wallet/errand/transaction
  cleanup; SQL-based integration tests also create wallet/errand/transaction
  fixtures through a test database connection. Those are test-environment
  requirements, not production application table operations.

## 3. Role-by-role privilege requirements

| Database role/context | Observed requirement for these tables/functions |
|---|---|
| `anon` | No current application direct table operation on wallets, transactions, or errands was found. The website public client is used for Auth/session and identity access. No direct financial-table grant is evidenced as required by the inspected application. |
| `authenticated` | No current website direct financial-table operation or direct call to a financial RPC was found. The website uses the authenticated session for profile/access checks and forwards the access token to Express. The financial RPCs are called server-side by the service-role client. Therefore direct financial table grants to `authenticated` are not shown as necessary by these call paths. |
| `service_role` | Required by current Express configuration for the direct `SELECT`s listed above, `INSERT transactions` on Paystack initialize, `UPDATE transactions.status` in the two active Paystack transitions, `UPDATE errands.escrow_status` in dispute handling, and `EXECUTE` on the called RPCs. The client also uses service role for profile/capability lookup. |
| Function owner / `SECURITY DEFINER` | Financial RPC bodies need the underlying table access used by their SQL: wallets, transactions, and/or errands. A `SECURITY DEFINER` call executes as the function owner, not as the invoking `service_role`. `accept_errand_atomic` and `complete_errand_atomic` source migrations explicitly set owner to `postgres`; the latest migrations for `create_errand_atomic`, `release_escrow_atomic`, and `credit_paystack_wallet_atomic` do not explicitly set the owner. Confirm deployed owners and `FORCE ROW LEVEL SECURITY` status before relying on owner bypass. |

The test helper
[`services/api/tests/helpers/supabaseAuth.js`](services/api/tests/helpers/supabaseAuth.js)
constructs a separate service-role admin client for test setup and a public-key
client for signing test users in. Integration tests may additionally use a
test-only database connection. Their fixture privileges should not be used to
justify production direct grants.

## 4. Financial and lifecycle RPC signatures

| RPC | Exact PostgREST argument names and source SQL types | Application call site(s) | Source security/grant pattern |
|---|---|---|---|
| `create_errand_atomic` | `p_client_id uuid`, `p_title text`, `p_description text`, `p_pickup_location text`, `p_delivery_location text`, `p_additional_instructions text`, `p_price numeric`, `p_idempotency_key text` | [`services/api/routes/errands.js`](services/api/routes/errands.js), called after customer authorization/input validation; integration coverage in `services/api/tests/runner-onboarding-supabase.integration.test.js` | Latest definition in [`20261129120500_extend_atomic_errand_creation_fields.sql`](supabase/migrations/20261129120500_extend_atomic_errand_creation_fields.sql) is `SECURITY DEFINER`, empty `search_path`, and grants execute to `service_role` after revoking `PUBLIC`, `anon`, and `authenticated`. |
| `credit_paystack_wallet_atomic` | `p_user_id uuid`, `p_reference text`, `p_amount numeric` | [`services/api/routes/paystack.js`](services/api/routes/paystack.js): verification and signed `charge.success` webhook; integration tests in `services/api/tests/paystackWalletFunding.integration.test.js` | [`20260909_sprint6_paystack_wallet_funding.sql`](supabase/migrations/20260909_sprint6_paystack_wallet_funding.sql) defines `SECURITY DEFINER`, empty `search_path`, and `service_role`-only execute. |
| `release_escrow_atomic` | `p_client_id uuid`, `p_errand_id uuid` | [`services/api/routes/errands.js`](services/api/routes/errands.js) client confirmation and [`services/api/jobs/escrow.js`](services/api/jobs/escrow.js) timed release; integration coverage in `services/api/tests/releaseEscrow.integration.test.js` and `services/api/tests/escrowAutoRelease.integration.test.js` | Latest definition in [`20260910_fix_release_escrow_atomic.sql`](supabase/migrations/20260910_fix_release_escrow_atomic.sql) is `SECURITY DEFINER`, empty `search_path`, and `service_role`-only execute. |
| `accept_errand_atomic` | `p_runner_id uuid`, `p_errand_id uuid` | [`services/api/routes/errands.js`](services/api/routes/errands.js); integration tests in `services/api/tests/acceptErrand.integration.test.js` | Latest definition in [`20261129130000_preserve_customer_runner_capabilities.sql`](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql) is `SECURITY DEFINER`, empty `search_path`, owner `postgres`, and `service_role`-only execute. |
| `complete_errand_atomic` | `p_runner_id uuid`, `p_errand_id uuid` | [`services/api/routes/errands.js`](services/api/routes/errands.js); lifecycle tests in `services/api/tests/errandStatusLifecycle.integration.test.js` | [`20260903_sprint6_errand_status_lifecycle.sql`](supabase/migrations/20260903_sprint6_errand_status_lifecycle.sql) defines `SECURITY DEFINER`, empty `search_path`, owner `postgres`, and `service_role`-only execute. |

No additional wallet/escrow financial RPC call site was found. The website also
calls `current_user_has_approved_runner_capability()` with no arguments, but
that is a non-financial RLS/access helper and not a wallet/transaction/errand
mutation RPC.

In all five financial/lifecycle API paths, RPC execution is issued by the
service-role Supabase client. The end-user identity is supplied by the
authenticated API as arguments; the functions' own checks and the API's
authentication/authorization are therefore security boundaries. These RPCs
should not be made executable by `anon` or `authenticated` without separately
proving that caller-supplied identity arguments cannot be spoofed.

## 5. RLS and authorization dependencies

### Source migration state (not a statement about deployed state)

- [`20260730_sprint5_security_rls.sql`](supabase/migrations/20260730_sprint5_security_rls.sql)
  enables RLS on `public.wallets` and drops the named legacy wallet-update
  policy. In the inspected migrations, there is no corresponding
  `ENABLE ROW LEVEL SECURITY` for `public.transactions`.
- [`20261129130000_preserve_customer_runner_capabilities.sql`](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql)
  enables RLS on `public.errands`, removes several older policies, and creates
  `errands_select_customer_or_approved_runner` for authenticated `SELECT`.
  The source migration creates no direct authenticated insert/update policy for
  errands.
- These source migrations do not prove current production RLS flags, policies,
  grants, function owners, or role attributes. The previously prepared
  production security inventory is the appropriate source for those live facts.

### What relies on RLS

- Website direct access to profile identity data and its
  `current_user_has_approved_runner_capability()` call uses the anon key plus a
  user session. That is an identity/access path; no financial-table access was
  found in website code.
- The source errands RLS policy is relevant to authenticated clients querying
  `public.errands` directly, but the inspected application currently routes
  errand data through Express. The Express Supabase client uses service role,
  so RLS is not the mechanism enforcing its row filtering.
- Direct API queries are privileged; user ownership restrictions are
  application-level checks and filters. Examples include `user_id = req.user.id`
  for wallet/transaction reads, client/runner filters for errand lists, the
  explicit caller-vs-errand-owner check before dispute updates, and admin
  middleware for admin reads.
- The financial lifecycle RPCs are called with service role and execute their
  bodies in `SECURITY DEFINER` context. Their internal ownership, state,
  amount, locking, and idempotency checks—not end-user RLS—govern those
  mutations.

## 6. Errand update and financial-field analysis

| Actor/path | Backend-enforced input and checks | Fields changed |
|---|---|---|
| Customer creates errand | Website payload allowlist contains title, description, pickup/delivery locations, instructions, and `price`; API validates the same fields. Client ID comes from the authenticated API identity, not the body. `create_errand_atomic` validates price/idempotency and balance, calculates payout as `floor(price * 0.8)`, reserves escrow, inserts the errand and ledger entry atomically. | Client supplies `price` as the errand amount, but does not directly set `payout_amount`, `client_id`, `assigned_runner_id`, `escrow_status`, or `status`. The function sets `client_id`, `payout_amount`, initial `status`, and locked escrow state. |
| Runner accepts | API requires runner capability and passes `req.user.id`; the RPC checks runner eligibility/availability, locks the rows, and requires a created, unassigned errand. | `status`, `assigned_runner_id`, `assigned_at`. No caller-supplied price, payout, client, or escrow field. |
| Runner completes | API requires runner capability and passes `req.user.id`; RPC checks that the runner is assigned and that status/escrow state permit completion. | `status`, `escrow_status`, `completed_at`. No price, payout, client, or assignment changes. |
| Client confirms escrow | API requires customer capability and passes `req.user.id`; RPC checks errand ownership, lifecycle, assigned runner, escrow coverage and payout; then moves wallet/ledger state atomically. | `status`, `escrow_status`, `confirmed_at`, plus wallet and ledger changes inside the function. No user-supplied price/payout/client/runner change. |
| Client or assigned runner disputes | API authenticates user, reads the errand, verifies client or assigned-runner ownership, and rejects if escrow is already `released`. It directly updates the row by ID. | Only `escrow_status = 'under_review'`. Current route does not require a particular prior lifecycle state or add the ownership predicate to the `UPDATE` statement itself after the preceding read. Because the database request uses service role, RLS does not contain this update. This is a direct write to a financial/lifecycle field and is the only runtime direct errand mutation found. |
| Admin errand paths | Admin list/detail endpoints use `authenticate` and `authorizeAdmin`; inspected service methods are reads only. | No direct errand update found. |

The only direct user-controlled financial value found is the customer’s
errand `price`, validated by the website/API and revalidated by
`create_errand_atomic`. `payout_amount` is calculated by the database function.
The client and runner do not directly update `price`, `payout_amount`,
`client_id`, `assigned_runner_id`, or `status`. `escrow_status` is directly
updated by the dispute endpoint as described above; other lifecycle transitions
are RPC-managed.

## 7. Potentially unnecessary grants and breakage if privileges are revoked

The source review cannot tell which grants production currently has. Compare
these dependencies against the live ACL/effective-privilege inventory before
considering any change.

### Grants not evidenced as needed by current production application code

- Direct financial-table grants to `anon` were not evidenced.
- Direct financial-table grants to `authenticated` were not evidenced by
  website or API table-call sites.
- Direct `DELETE` on all three tables is not used by runtime code.
- Direct wallet `INSERT`, `UPDATE`, or `DELETE` is not used by runtime code;
  wallet writes occur inside the errand/Paystack RPCs.
- Direct transaction `DELETE` is test cleanup only. Transaction `INSERT` and
  `UPDATE` are active Paystack dependencies.
- Direct errand `INSERT` or `DELETE` is not used by runtime code. Errand
  creation is an RPC; acceptance/completion/release are RPCs.
- Broad errand `UPDATE` is not needed by inspected runtime code; the dispute
  endpoint changes only `escrow_status`. Direct broad update remains a code
  dependency until that endpoint is routed through an appropriately constrained
  database operation.
- Broad transaction `UPDATE` is not needed for inspected runtime transitions:
  direct updates change `status`; Paystack funding completion is an RPC.

These are application-code findings, not claims that a grant is safe to remove:
external integrations, dashboard workflows, and uninspected operational tools
may have additional dependencies.

### Operations that would break if the corresponding direct service-role grant were removed

| Revoked direct privilege | Current dependent behavior |
|---|---|
| `SELECT wallets` | Wallet endpoints, dashboard wallet balance, admin client wallet aggregates, and Paystack transfer-failure wallet lookup. |
| `SELECT transactions` | Customer transaction list/analytics and Paystack verify/webhook transaction lookups. |
| `INSERT transactions` | Paystack initialization cannot create the pending deposit ledger row. |
| `UPDATE transactions` / `UPDATE(status)` | Failed-initialization marking and successful transfer webhook completion fail. |
| `SELECT errands` | Customer/runner lists, socket lookup, dispute lookup, escrow scheduler scan, dashboard/analytics, and admin errand/client aggregates fail. |
| `UPDATE errands` / `UPDATE(escrow_status)` | The direct dispute endpoint fails. Lifecycle RPC mutations are a separate function-owner dependency. |
| `EXECUTE` on `create_errand_atomic` | Customer errand creation fails. |
| `EXECUTE` on `accept_errand_atomic` | Runner acceptance fails. |
| `EXECUTE` on `complete_errand_atomic` | Runner completion fails. |
| `EXECUTE` on `release_escrow_atomic` | Client confirmation and automatic release fail. |
| `EXECUTE` on `credit_paystack_wallet_atomic` | Verified Paystack funding and successful charge webhooks cannot credit wallets. |

Revoking direct privileges from `anon` or `authenticated` should not break an
inspected financial-table call path, but must be checked against external
consumers. Revoking service-role table grants wholesale would break the direct
API reads/writes listed above even though the RPCs themselves use
`SECURITY DEFINER`.

## 8. Recommended target permission architecture

1. Keep the service-role key server-only. Do not provide it to browser code or
   ordinary authenticated clients.
2. Keep direct wallet and transaction balance mutation behind narrowly scoped,
   atomic RPCs. The current errand creation, escrow release, and Paystack credit
   functions follow this broad pattern; retain `SECURITY DEFINER`, a fixed
   empty `search_path`, explicit identity/state checks, and execute grants only
   to the trusted server role unless each function is redesigned to derive and
   validate the caller identity itself.
3. Keep `anon` and `authenticated` from direct financial-table writes. Use RLS
   policies for any intentionally supported user-facing direct reads, and do
   not rely on RLS to constrain service-role requests.
4. Reduce server direct table privileges to those required by the inspected
   paths. The current code still needs direct reads on each table, transaction
   insert and status update, and errand `escrow_status` update. Prefer migrating
   the last two direct mutation paths to narrowly validated database operations
   before removing those grants; preserve direct SELECT paths or redesign them
   to use authenticated RLS or server-side read functions first.
5. Ensure database functions have deliberate, verified owners and review
   whether any target table has `FORCE ROW LEVEL SECURITY`. An owner with
   `SECURITY DEFINER` does not automatically bypass forced RLS.
6. Confirm actual policies, ACLs, effective privileges, function definitions,
   owners and execution privileges from the existing read-only production
   inventory before preparing any production changes. This report is not a
   production authorization result.

## Limitations

- No live production grants, policies, RLS flags, function owners, or PostgreSQL
  role attributes were queried; verify them from the user-run Dashboard
  inventory.
- No external clients, undocumented administrative tools, operational SQL, or
  deployment-specific jobs outside this repository were assessed.
- Test fixture permissions are intentionally distinguished from runtime
  production dependencies.
