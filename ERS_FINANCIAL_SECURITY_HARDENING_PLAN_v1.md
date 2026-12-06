# ERS Financial Security Hardening — Remediation Plan v1.0

**Status:** Planning only; no implementation or production changes made  
**System:** Existing ERS Next.js website, Express API, Supabase Auth/PostgreSQL,
Paystack, and existing wallet/transaction/errand tables

## 1. Executive summary

Production currently grants `anon`, `authenticated`, `postgres`, and
`service_role` broad privileges on the three financial tables, while the
application sends all inspected database requests through an Express
service-role client. The website uses public-key clients and forwards a
verified user's token to Express for errand submission. The source review
therefore finds no application requirement for direct `anon` financial-table
access or direct customer/runner financial-table writes. It does find several
necessary service-role direct reads and a small set of direct writes that must
be preserved until replaced or column-scoped.

The highest-priority correctness issue is deployed/source RPC drift:
production `create_errand_atomic` has seven arguments where current source and
API expect eight; the deployed Paystack-credit and escrow-release bodies differ
from their source versions; and the observed release body trusts the stored
runner payout without independently checking the approved 80/20 split or payout
consistency with escrow. The production details supplied do not identify
precise argument types for the deployed seven-argument routine, signatures or
owners for the other observed RPCs, nor any production observations for
`accept_errand_atomic` and `complete_errand_atomic`. These are explicit
pre-deployment investigation gates.

Recommended sequencing:

1. Reconcile production schema and migration history without replaying missing
   historical migrations blindly.
2. Contain unnecessary broad grants while preserving required service-role
   reads, transaction creation/status updates, dispute updates, and RPC execute.
3. Reconcile each RPC with a forward, reviewed migration and compatibility plan.
4. Replace direct dispute and Paystack status writes with narrow atomic
   operations; then tighten the remaining service-role column privileges.
5. Continue customer frontend work in parallel against mock data and stable API
   contracts; do not make frontend delivery wait for every database change.

This is not a migration or executable change plan. No code, database resource,
or configuration has been changed.

## 2. Verified production findings

The following are **user-provided production observations** for this plan; they
were not independently queried during this task.

| Area | Confirmed baseline |
|---|---|
| RLS | `wallets`, `transactions`, and `errands` all have RLS enabled and not forced. |
| `wallets` policy | `Users can read own wallet`: SELECT scoped by `auth.uid() = user_id`. |
| `transactions` policies | No policies returned. |
| `errands` policies | `Clients can insert errands`, `clients_read_own_errands`, `clients_update_pending_errands`, `runner_read_assigned_errands`, `runners_read_available_errands`, `runners_update_assigned_errands`. Customer/runner UPDATE policies constrain rows, not columns. |
| Direct table ACLs | `anon`, `authenticated`, `postgres`, and `service_role` have SELECT, INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, and MAINTAIN on all three tables. No explicit column ACL entries were returned. |
| Effective privileges | `anon`, `authenticated`, and `service_role` have SELECT, INSERT, UPDATE, DELETE on all three tables. |
| Migration history | 11 entries, ending in `20260909103216 — sprint6_paystack_wallet_funding`. Several expected repository versions are not exact matches. This is migration-history drift, not proof that schema changes are absent. |
| Financial RPCs | Production `create_errand_atomic` has seven arguments, unlike the expected eight-argument source API. `credit_paystack_wallet_atomic` and `release_escrow_atomic` bodies differ from expected source. |
| Escrow release | Observed production function trusts persisted `payout_amount` and lacks the required independent 80% payout and payout-versus-escrow consistency checks. |
| RPC security attributes | The three inspected production RPCs are `SECURITY DEFINER`, have empty `search_path`, and have effective execute privileges only for `service_role`. Their observed owners and, for two functions, exact production signatures were not included in the provided findings. |
| Business rule | Runner receives 80%; ERS retains 20%. For ₦5,000, runner payout is ₦4,000 and ERS commission is ₦1,000. This must not change. |

### Critical limitations of the supplied observations

- The exact production `create_errand_atomic` seven-argument types/names are
  not provided. The source expects the eight-argument signature in section 6.
- The production `credit_paystack_wallet_atomic` and
  `release_escrow_atomic` identity arguments and deployed owners are not
  specified. Body hash mismatch is confirmed; exact deployed definitions are
  not available in the observations supplied here.
- No production signature, body, owner, security flag, or execute-privilege
  result was supplied for `accept_errand_atomic` or `complete_errand_atomic`.
- Production schema/object state must be inspected before deciding whether a
  repository migration is missing, applied under another version, or
  represented by manual schema changes.

## 3. Application permission dependency matrix

The prior
[application permission dependency audit](ERS_FINANCIAL_DATABASE_PERMISSION_DEPENDENCY_AUDIT.md)
was checked against the current source for this plan. The main conclusions
remain supported by current code:

- [`services/api/supabase.js`](services/api/supabase.js) constructs the shared
  Express database client using `SUPABASE_SERVICE_ROLE_KEY`.
- The website uses public/anon-key clients. Its customer errand submission
  forwards the user's access token to Express; it does not directly query the
  three financial tables.
- Financial RPCs are invoked by Express's service-role client. API
  authentication and authorization establish the user identity; `req.user.id`
  is passed to applicable functions.
- The service-role client bypasses RLS, so API filters and checks—not those
  RLS policies—protect requests made through this client.
- Tests that seed or delete financial fixtures are not production
  application-permission requirements.

| Table | Runtime direct reads | Runtime direct writes | RPC-body access | Request context |
|---|---|---|---|---|
| `public.wallets` | SELECT for wallet endpoints, dashboard totals, admin client wallet aggregates, and Paystack transfer-failure lookup | None found in normal routes | Create errand, Paystack credit, escrow release insert/update/select as required by function logic | Direct API: `service_role`; RPC body: `SECURITY DEFINER` owner |
| `public.transactions` | SELECT for user transaction list/analytics, Paystack verification/webhook lookups | INSERT pending Paystack deposits; UPDATE status on failed initialization and successful transfer webhook | Create errand escrow ledger; escrow release ledger; Paystack deposit credit and status completion | Direct API: `service_role`; RPC body: `SECURITY DEFINER` owner |
| `public.errands` | SELECT for user lists, socket lookup, dispute, escrow scheduler, analytics/dashboard, admin lists and client activity | UPDATE `escrow_status` to `under_review` in the dispute route; no runtime direct insert/delete found | Create, accept, complete, and release lifecycle functions | Direct API: `service_role`; RPC body: `SECURITY DEFINER` owner |

### Role dependency summary

| Role | Current code dependency | Target |
|---|---|---|
| `anon` | No direct financial-table operation or financial RPC call identified. | No direct privileges on these tables and no financial RPC execute. |
| `authenticated` | Website currently has no direct financial-table reads/writes; the app sends user requests through Express. Production RLS policies suggest potential direct client access, but that is not an observed current website dependency. | No direct financial-table writes or financial RPC execute. Prefer no direct table access; if direct reads are intentionally retained, grant only the needed SELECT with matching RLS and explicit tests. |
| `service_role` | API SELECT on all three tables; INSERT transactions; limited UPDATE transactions.status and errands.escrow_status; execute on five lifecycle/payment RPCs. | Keep these narrow requirements until endpoints are moved to RPCs or authenticated RLS reads. Remove unrelated destructive/administrative grants. |
| `postgres` / function owner | Existing object owner and the execution identity for `SECURITY DEFINER` RPC bodies. It has inherent owner powers and may bypass RLS unless tables use `FORCE ROW LEVEL SECURITY`. | Preserve deliberate ownership during initial remediation. Verify owner and `FORCE RLS`; consider a constrained non-login function owner only as a separately designed future change. |

Detailed endpoint dependencies:

- [`services/api/app.js`](services/api/app.js): `SELECT wallets` by authenticated
  `user_id`; `SELECT errands` by ID for socket ownership/tracking.
- [`services/api/routes/errands.js`](services/api/routes/errands.js): errand
  list SELECT; transaction history/analytics SELECT; dispute SELECT then
  `UPDATE errands.escrow_status`; wallet SELECT; create/accept/complete/release
  RPC calls.
- [`services/api/routes/paystack.js`](services/api/routes/paystack.js):
  transaction INSERT for pending deposit; transaction SELECT for verification
  and webhook; transaction status UPDATE on initialization failure and
  transfer success; `credit_paystack_wallet_atomic` RPC for verified deposits.
- [`services/api/jobs/escrow.js`](services/api/jobs/escrow.js): SELECT errands
  and release RPC for overdue completed work.
- Admin and analytics services make SELECTs only on the listed financial
  tables.
- [`services/api/services/fraudGuard.js`](services/api/services/fraudGuard.js)
  defines withdrawal-related transaction reads, but no current caller was
  found. Withdrawal endpoints currently return not-available responses; verify
  this remains true before treating the utility as dead code.

## 4. Target database permission model

### 4.1 Broad grants confirmed unnecessary to inspected runtime code

Subject to confirmation that no external client, dashboard integration, or
operational script depends on them:

| Grant | Target decision | Rationale |
|---|---|---|
| `anon`: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN on all three tables | Remove | No anonymous application financial-table calls. Public website access is mediated by Auth and Express. |
| `anon`: SELECT on all three tables | Remove | No anonymous financial reads found. RLS policy presence is not itself a reason to grant access. |
| `authenticated`: INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER, MAINTAIN on all three tables | Remove | Customer and runner writes go through authenticated API routes and RPCs. Row-level policies alone do not prevent modifying protected columns. |
| `authenticated`: SELECT on wallets/transactions/errands | Remove unless an independently confirmed direct client exists | Existing website source uses API access, not direct financial-table queries. If retained for another client, scope with column privileges and RLS; there is currently no transaction policy. |
| `service_role`: TRUNCATE, DELETE, REFERENCES, TRIGGER, MAINTAIN on all three tables | Remove | No production runtime operation requires these privileges. Test cleanup is not a production dependency. |
| `service_role`: broad UPDATE on wallets | Remove | Normal application writes are inside `SECURITY DEFINER` financial RPCs, not direct wallet updates. |
| `service_role`: broad UPDATE on transactions | Replace with status-only update privilege, then remove after status updates use an RPC | Current direct updates change `status` only. |
| `service_role`: broad UPDATE on errands | Replace with `escrow_status`-only update privilege, then remove after dispute uses an RPC | Current direct errand update changes only `escrow_status`. |
| `service_role`: broad INSERT on wallets/errands | Remove | Current application inserts for these tables occur inside database functions. |
| `service_role`: broad INSERT on transactions | Replace with column-limited INSERT on fields used for Paystack pending deposits; retain until moved behind an RPC | Paystack initialization directly inserts a pending deposit. |

`postgres` is the table owner / privileged database role in this architecture.
Do not treat its effective privileges as an ordinary API grant. Revoking explicit
ACL entries from an owner does not remove inherent owner powers. Avoid changing
ownership or owner attributes as part of a first-pass grant cleanup.

### 4.2 Minimal privileges to keep temporarily

Keep until the indicated path has been replaced and deployed:

- `service_role` SELECT on wallets, transactions, and errands for the API
  endpoints, dashboard, analytics, admin views, and scheduled job.
- `service_role` INSERT on the minimum transaction columns required for
  Paystack initialization.
- `service_role` UPDATE on transaction `status` for initialization failure
  and transfer success.
- `service_role` UPDATE on errand `escrow_status` for dispute opening.
- `service_role` EXECUTE on the five current RPCs that Express calls.
- The function owner’s required underlying table access. A
  `SECURITY DEFINER` function uses its owner’s rights, not the invoker’s
  service-role table grants.

Do not remove service-role SELECT or execute privileges merely because RLS is
enabled. RLS is not a boundary for service-role requests.

### 4.3 Privileges to replace before removal

- Replace direct Paystack transaction status changes with an atomic,
  validated status-transition operation before removing UPDATE(status).
- Replace dispute update with a narrow server-side RPC before removing
  UPDATE(escrow_status).
- Optionally move transaction initialization to an RPC if operational policy
  requires zero direct service-role writes. The RPC must validate the server
  supplied owner, NGN amount, generated reference and uniqueness; it must not
  trust user-selected owner/reference.
- Keep direct SELECTs until each consuming route has been moved to
  authenticated RLS or a reviewed server-side read interface.

Column-level service-role ACLs are the transition step, not the complete
security boundary: service role is still privileged, and RLS does not constrain
it. An RPC is preferable for multi-field state transitions and atomicity.

## 5. RLS and errand authorization recommendations

### 5.1 Target access paths

Use the existing Express API as the single financial authorization boundary.
Verify Supabase Auth tokens, derive user identity from the verified token, apply
role/capability authorization, and call carefully scoped RPCs. Do not pass
untrusted caller IDs as authority. Since service role can bypass RLS, put
ownership and state checks inside each RPC as well as in the API.

Keep RLS enabled on all three financial tables. For a service-role-only data
path, `anon`/`authenticated` should not receive direct table grants. Retain
authenticated SELECT only if an actual direct client is approved and tested;
then require per-user RLS policies, particularly for transactions, where the
production inventory reported no policy. Avoid relying on RLS UPDATE policies
to protect particular columns: row predicates do not provide field-level
immutability.

The existing production errands policies permit INSERT and UPDATE to clients
and runners. They should be reviewed as potential direct-write exposure:
authenticated table grants plus an UPDATE policy can allow modification of
financial/lifecycle columns unless column privileges or server-side controls
restrict them. Source migration policy state and the supplied production
policy list differ; resolve this drift before changing policy definitions.

### 5.2 Protected errand fields

Treat the following as server/function-owned after creation:

- `price`: validated customer input only at creation; immutable thereafter.
- `payout_amount`: database-calculated; immutable thereafter.
- `client_id`: assigned from verified identity; immutable thereafter.
- `assigned_runner_id`: set only by accept operation; changed only through an
  explicitly designed reassignment/cancellation process.
- `status`: canonical lifecycle function only.
- `escrow_status`: canonical lifecycle/dispute functions only.

For intentional customer edits while still pending, allow only an explicit
allowlist of non-financial descriptive fields (for example title, description,
pickup/delivery locations, instructions) and only while the errand has no
accepted runner and the precise pending state permits modification. Do not
infer allowed columns from the current `clients_update_pending_errands` policy;
inspect its USING and WITH CHECK expressions and the exact customer UI contract.

Runner marketplace visibility and assigned-runner reads should remain
functional. Runner acceptance/completion should remain available through
`accept_errand_atomic` and `complete_errand_atomic`; do not grant broad direct
runner UPDATE merely to preserve those actions.

### 5.3 Replace broad dispute update

Replace the `POST /errands/:id/dispute` direct service-role UPDATE in
[`services/api/routes/errands.js`](services/api/routes/errands.js) with a
narrow `open_errand_dispute_atomic`-style operation:

1. API authenticates user and passes verified `req.user.id`; the request body
   cannot supply the actor identity.
2. Function locks the errand row and checks actor is `client_id` or
   `assigned_runner_id`.
3. Function permits dispute only in explicit lifecycle states, determined with
   product approval (at minimum do not allow released escrow to be disputed).
4. Function validates current escrow state and only transitions an allowed
   state to `under_review`.
5. Repeated calls when already under review return a safe idempotent result;
   conflicting terminal states are rejected.
6. If a durable dispute history is required, use the existing errand event/audit
   mechanism and an idempotency key/unique constraint; do not create a second
   financial ledger.
7. Grant EXECUTE only to service role; use SECURITY DEFINER with fixed empty
   search path and explicit ownership/state validation.

After deployment and compatibility verification, remove the direct
service-role UPDATE privilege from errands.

## 6. Financial RPC reconciliation matrix

Repository signatures/call sites below were checked against current code and
the latest inspected migration sources. Production details are only those
explicitly supplied in section 2; unknown facts are called out rather than
assumed.

| RPC | Production observation | Latest repository source / application signature | Source owner/config | Required correction and compatibility risk |
|---|---|---|---|---|
| `create_errand_atomic` | Seven arguments; exact deployed argument types/names and owner not provided. SECURITY DEFINER, empty search path, service-role-only effective execute. Body/signature needs reconciliation. | Eight arguments: `(p_client_id uuid, p_title text, p_description text, p_pickup_location text, p_delivery_location text, p_additional_instructions text, p_price numeric, p_idempotency_key text)`. Latest: [`20261129120500_extend_atomic_errand_creation_fields.sql`](supabase/migrations/20261129120500_extend_atomic_errand_creation_fields.sql). API sends all eight in [`routes/errands.js`](services/api/routes/errands.js). | Source sets SECURITY DEFINER and empty search path; latest migration does not explicitly set owner. Source revokes PUBLIC/anon/authenticated execute and grants service_role. | Reconcile schema/history, exact deployed overloads and dependencies. Install/reconcile canonical eight-argument implementation, preserve atomic escrow/ledger/idempotency and 80/20 payout. Do not blindly drop seven-argument or other overloads; clients/external jobs may call them. Current API's eight-argument request may fail against the observed seven-argument deployment. |
| `credit_paystack_wallet_atomic` | Body hash differs; exact deployed signature and owner not provided. SECURITY DEFINER, empty search path, service-role-only effective execute. | `(p_user_id uuid, p_reference text, p_amount numeric)`. Latest: [`20260909_sprint6_paystack_wallet_funding.sql`](supabase/migrations/20260909_sprint6_paystack_wallet_funding.sql). API calls from verify and charge-success webhook. | Source SECURITY DEFINER, empty search path; owner not explicitly set; execute granted to service_role after revoke from PUBLIC/anon/authenticated. | Compare full definition and indexes/constraints. Restore or consciously forward-port validation for pending Paystack deposit, user/reference/amount/provider/type binding, wallet and transaction locks, single credit, completion and duplicate delivery. Compatibility risk: changed status/error or idempotent response behavior affects verify/webhook retries. |
| `release_escrow_atomic` | Body hash differs. Observed body trusts persisted payout and lacks independent payout/escrow consistency checks. Exact deployed signature and owner not provided. SECURITY DEFINER, empty search path, service-role-only effective execute. | `(p_client_id uuid, p_errand_id uuid)`. Latest: [`20260910_fix_release_escrow_atomic.sql`](supabase/migrations/20260910_fix_release_escrow_atomic.sql). API calls on client confirm and scheduled release. | Source SECURITY DEFINER, empty search path; owner not explicitly set; execute granted to service_role after revoke from PUBLIC/anon/authenticated. | Correct and test price/payout/commission/escrow/idempotency/ledger checks below. Must not pay using unverified stored `payout_amount`. Compatibility risk: reject legacy rows whose stored amounts or escrow state do not match; inventory and resolve them before cutover. |
| `accept_errand_atomic` | No production definition/signature/owner result supplied; production state unverified. | `(p_runner_id uuid, p_errand_id uuid)`. Latest definition is in [`20261129130000_preserve_customer_runner_capabilities.sql`](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql), superseding [`20260902_fix_accept_errand_atomic.sql`](supabase/migrations/20260902_fix_accept_errand_atomic.sql). API sends both UUIDs. | Latest source SECURITY DEFINER, empty search path, owner `postgres`, service_role-only execute. Checks runner eligibility/approval, availability, active errand, and target state; atomically assigns/status updates. | Inspect live signature/body/owner/ACL before modifying. Confirm all approval checks, locks, available/created conditions, and `assigned_at` (not stale `accepted_at`) behavior. Compatibility risk: authorization or lifecycle tightening can reject runners previously allowed by stale deployment. |
| `complete_errand_atomic` | No production definition/signature/owner result supplied; production state unverified. | `(p_runner_id uuid, p_errand_id uuid)`. Latest source: [`20260903_sprint6_errand_status_lifecycle.sql`](supabase/migrations/20260903_sprint6_errand_status_lifecycle.sql). API sends both UUIDs. | Source SECURITY DEFINER, empty search path, owner `postgres`, service_role-only execute. Checks assigned runner, accepted status and locked escrow before completion. | Inspect live definition and grants. Preserve only accepted-to-completed transition and `awaiting_confirmation` escrow state. Compatibility risk: rows in inconsistent status/escrow combinations will be rejected and need triage, not silent coercion. |

### 6.1 Escrow-release invariants required before cutover

Implement and test the following as one transaction in the release RPC:

1. Lock the errand; verify it belongs to `p_client_id`, has an assigned runner,
   is in the approved completed/awaiting-confirmation state, and is not under
   review or already released except for the explicit idempotent-success path.
2. Derive the financial amount from authoritative errand `price`, not a
   fallback to `payout_amount`.
3. Require a valid positive price and calculate
   `expected_runner_payout = floor(price * 0.80)`.
4. Independently validate persisted `payout_amount` equals the calculated
   payout, or use the calculated value and reject/quarantine inconsistent rows
   according to an approved legacy-data policy. Never blindly trust the stored
   payout.
5. Calculate `ERS commission = price - expected_runner_payout`; confirm
   nonnegative amounts and preserve the approved 80/20 rule. Do not invent a
   separate commission wallet or balance formula.
6. Lock the client wallet and confirm its escrow coverage is at least the full
   errand price. Confirm what `escrow_balance` means and whether reservations
   aggregate multiple errands before using it as this check.
7. Verify a matching completed escrow-lock ledger record exists for this errand
   and expected amount, according to the existing ledger schema. Define the
   handling of legacy rows with missing/duplicate locks before production
   deployment.
8. Debit the errand's full escrow amount and credit exactly the calculated
   runner payout once. The treatment/location of the ERS commission is a
   business/accounting decision requiring reconciliation with existing wallet
   field semantics; do not infer an undisclosed balance equation.
9. Insert one release ledger entry with deterministic per-errand idempotency
   key and a database uniqueness guarantee. A retry after successful release
   must return the already-finalized result without reapplying balances.
10. Atomically finalize errand status/escrow fields. Any failure rolls back
    wallet, ledger, and errand changes together.

The release migration must not be applied until production rows and current
wallet/ledger semantics have been inventoried and legacy inconsistencies have a
reviewed disposition.

## 7. Wallet and transaction integrity plan

### Wallet fields and balance semantics

The baseline source schema has numeric `balance`, `pending_balance`,
`available_balance`, and `escrow_balance` columns; current functions mutate
some of these in different combinations. The repository and supplied
observations do not establish a safe universal relationship among the four
fields. Before adding a balance equation, constraint, migration, or
reconciliation job:

1. Document each field's product/accounting meaning and whether it is inclusive
   or exclusive of pending funds, escrow, and completed payouts.
2. Inventory every wallet write across all repository versions and production
   RPC definitions.
3. Reconcile that meaning with transaction types/statuses and historical
   operations.
4. Obtain finance/product approval for any invariant and legacy data treatment.

Do not add an assumed equality such as total balance equals the sum of
available, pending, and escrow without that evidence.

### Required atomic operations

- Errand creation: wallet reservation, errand insert, escrow-lock ledger record,
  and idempotency behavior in one transaction.
- Paystack credit: locked wallet and pending ledger transaction, verified
  provider/reference/owner/amount binding, wallet credit and transaction
  completion in one transaction.
- Errand acceptance/completion: lock and validate lifecycle state, then update
  status/assignment atomically.
- Escrow release: all invariants in section 6.1 in one transaction.
- Dispute opening: ownership/state check and transition in one transaction.
- Paystack transaction status changes: pending-to-terminal changes must be
  state-conditional and concurrency-safe, preferably through a narrow RPC.
- No withdrawal/refund operation should mutate wallet state until a complete
  atomic path, idempotency strategy, and ledger representation are approved.

### Ledger immutability and constraints

- Remove direct DELETE on financial tables after dependency confirmation.
- Prevent changes to transaction identity/financial columns after insertion
  (`user_id`, `errand_id`, `amount`, `type`, provider `reference`, and
  idempotency key), except through an explicitly reviewed correction process.
- Current Paystack behavior mutates a transaction's `status`; therefore do not
  describe the existing table as strictly append-only. Preserve the existing
  ledger table and allow only validated status transitions, or use existing
  event/audit facilities if append-only event history is approved. Do not add a
  parallel transaction ledger.
- Add partial unique constraints/indexes for non-null provider references and
  owner/idempotency keys if the live schema lacks equivalent valid indexes.
  Existing source migrations define these indexes, but production migration
  history is drifted; verify actual indexes before planning a duplicate.
- Consider validated constraints for positive amount, allowed transaction
  type/status, and nonnegative balances only after legacy rows and field
  meanings are reviewed. Add constraints as `NOT VALID`/validate in a staged
  manner only if supported by the deployed PostgreSQL version and operational
  plan; no such SQL is proposed here.
- Ensure transaction-to-errand/user references and uniqueness constraints
  match current data and intended retention/deletion rules. Do not cascade
  deletes through financial history.

## 8. Paystack and escrow remediation plan

### Paystack

Current code in [`services/api/routes/paystack.js`](services/api/routes/paystack.js)
already:

- Validates the requested numeric amount is positive and has at most two
  decimal places, then converts it to integer kobo.
- Generates the payment reference server-side.
- Creates a pending transaction tied to the authenticated user before
  initializing Paystack.
- On user verification, matches reference, owner, provider, and deposit type,
  retrieves the provider payment, checks success/reference/amount, then calls
  the atomic credit RPC.
- Validates webhook signature with HMAC-SHA512 and constant-time comparison;
  Express configures raw-body parsing for the webhook path.
- Uses the same credit RPC for user verification and the charge-success
  webhook; the RPC checks reference/owner/amount/provider/type and pending
  status and returns completed rows idempotently.

Gaps and proposed changes:

1. **NGN currency:** Paystack transfer recipient creation sets `NGN`, but
   transaction initialization does not send an explicit currency and neither
   verification nor `charge.success` handling checks provider currency.
   Explicitly send/expect `NGN` at initialization and verify the provider's
   currency equals `NGN` before credit. Ensure signed webhook event currency
   is also checked.
2. **Minor units:** Keep the existing naira API contract only if approved, but
   parse the decimal value without floating-point ambiguity, enforce a
   positive integer number of kobo, enforce safe bounds, and compare exact
   integer minor units against Paystack. Keep ledger amount units explicit.
   Confirm whether the business permits fractional naira before tightening to
   whole naira; errand prices currently require whole units.
3. **Reference:** Preserve server-generated references and the unique
   non-null-reference constraint; never accept caller-selected references.
4. **Ownership:** Keep user verification bound to the authenticated user's
   pending deposit. Webhook has no user session, so it must derive owner and
   amount exclusively from the unique server-created ledger row for the
   reference.
5. **Webhook signature:** Preserve raw bytes before JSON parsing, verify
   signature before processing, reject malformed/missing signatures, and test
   body-parser ordering plus replay/duplicate deliveries.
6. **Duplicate credit:** Preserve row locks, unique reference, pending-state
   validation, single transaction commit, and idempotent completed retry in
   the RPC. Do not rely solely on endpoint-level duplicate checks.
7. **Failed initialization:** The API attempts to mark the pending row failed,
   but currently does not check or return the status-update error. Treat
   failure-to-mark as an explicit operational error and reconcile the
   transaction later; do not let an uncertain provider result be treated as
   definitely unpaid.
8. **Abandoned/pending payments:** No scheduled reconciliation for abandoned
   deposits was identified. Add an API job through the existing Express
   deployment (not a new backend) to reconcile old pending references against
   Paystack status, with a reviewed expiry window, rate limits, retries, and
   state-conditional idempotent updates. Do not mark a payment failed solely
   due to age if provider outcome is uncertain.
9. **Transfers/withdrawals:** Withdrawal endpoints currently return
   unavailable; `transfer.failed` explicitly returns 501 rather than making a
   non-atomic refund. Keep that safe behavior until a separately approved
   atomic withdrawal/refund lifecycle exists.

No payment provider configuration or secret is included in this plan.

### Escrow

Correct `release_escrow_atomic` using section 6.1 and inspect the deployed
definition first. Legacy payout, escrow, or lock-ledger inconsistencies must be
measured and given an approved resolution before the corrected RPC is enabled.
Maintain the 80% Runner / 20% ERS rule without changing how the commission is
represented until field/accounting semantics are confirmed.

## 9. Phased implementation roadmap

All changes below are proposals for later approval. File lists identify likely
existing files to update; no files are changed by this plan. Database work
requires forward migrations, not edits/replays of old migration files.

| Phase | Scope | Files / migration dependencies | Risk | Dependencies | Verification |
|---|---|---|---|---|---|
| 0. Reconcile live baseline | Compare current deployed columns, policies, ACLs, constraints/indexes, all overloads/owners/ACLs for five RPCs, and migration history against every repository migration. Map missing migration IDs to actual schema, including the 11-entry history ending `20260909103216`. | Read only: [security inventory SQL](ERS_PRODUCTION_REMAINING_SECURITY_INVENTORY.sql), [original inventory SQL](ERS_MILESTONE_7_6_1_SUPABASE_READ_ONLY_INVENTORY.sql), `supabase/migrations/*`. No new migration. | Low operational impact; high risk if skipped. | Approved read-only production outputs; DBA/source-owner review. | Signed object-by-object drift matrix; do not infer absence from history. Record exact signatures, definitions, owners, `proconfig`, ACLs, and external dependencies. |
| 1. Permission containment | Remove direct `anon` privileges and unnecessary `authenticated` writes after direct-client confirmation. Remove service-role TRUNCATE, DELETE, REFERENCES, TRIGGER, MAINTAIN. Retain required SELECTs; replace broad service-role INSERT/UPDATE with column ACLs where supported. | New forward migration required after Phase 0. No historical migration edits. No application file required for pure ACL containment; may require deployment sequencing if direct external clients exist. | Medium: hidden client/ops dependency could break; privilege removal is reversible. | Phase 0; dependency inventory complete; explicit approval for authenticated SELECT removal. | Role-context tests for anon/auth/service; API smoke tests in staging; confirm read endpoints, pending Paystack insert/status update, and dispute update still work. |
| 2. Reconcile atomic errand creation | Bring `create_errand_atomic` to the exact eight-argument API contract while safely retiring or preserving the observed seven-argument overload. Verify source behavior and 80/20 payout. | New forward migration; source reference [20261129120500_extend_atomic_errand_creation_fields.sql](supabase/migrations/20261129120500_extend_atomic_errand_creation_fields.sql); caller [services/api/routes/errands.js](services/api/routes/errands.js); website proxy/form [customer-errand-submission.ts](apps/website/lib/customer-errand-submission.ts), [errand-form.tsx](apps/website/app/customer/errand-form.tsx). | High: signature mismatch can break creation; duplicate/legacy overload could remain executable. | Phase 0 exact overload and dependent-call discovery; staging DB; API compatibility decision. | Create with valid/invalid balance, replay same key, reject changed payload under same key, concurrent same-key request, assert ₦5,000 gives ₦4,000 payout and ₦1,000 commission. Verify no direct client write. |
| 3. Harden escrow release | Correct deployed release function to validate price, expected payout, escrow coverage, lock ledger, deterministic idempotency, exact wallet/ledger/errand atomicity. | New forward migration; source reference [20260910_fix_release_escrow_atomic.sql](supabase/migrations/20260910_fix_release_escrow_atomic.sql); caller [routes/errands.js](services/api/routes/errands.js) and [jobs/escrow.js](services/api/jobs/escrow.js). Do not alter old migration. | Critical/high: direct financial mutation; legacy inconsistent rows; retries and scheduler concurrency. | Phase 0; approved definitions of wallet fields and legacy-data disposition; test isolated DB. | Positive release, retry, concurrent release, non-owner, wrong lifecycle, missing runner, insufficient escrow, payout mismatch, lock-ledger mismatch; verify rollback leaves all involved rows unchanged on any failed precondition. |
| 4. Reconcile Paystack credit and API transitions | Align credit RPC with source checks; centralize pending-to-completed/failed status transitions; enforce NGN and exact minor-unit matching; make error/reconciliation outcomes explicit. | New forward migrations for RPC/status operations; source [20260909_sprint6_paystack_wallet_funding.sql](supabase/migrations/20260909_sprint6_paystack_wallet_funding.sql); API [routes/paystack.js](services/api/routes/paystack.js); existing tests [paystackWalletFunding.integration.test.js](services/api/tests/paystackWalletFunding.integration.test.js), [paystackWebhookRawBody.test.js](services/api/tests/paystackWebhookRawBody.test.js). | High: payment settlement/provider state mismatch; webhook replay; currency/rounding compatibility. | Phase 0; RPC definition review; Paystack contract and currency policy approval; staging Paystack test mode only when approved. | Currency mismatch rejected; amount below/equal/above precision boundaries; wrong user/reference/provider/type; duplicate webhook; concurrent verify/webhook; DB rollback; failed and abandoned pending reconciliation. |
| 5. Replace direct dispute write | Add narrow atomic dispute operation, use verified actor ID, explicit allowed states and idempotent repeat; remove direct UPDATE(escrow_status) after deployment. | New forward migration; update [services/api/routes/errands.js](services/api/routes/errands.js); likely focused route/RPC tests. Existing lifecycle source references [20260903_sprint6_errand_status_lifecycle.sql](supabase/migrations/20260903_sprint6_errand_status_lifecycle.sql) and current policy history. | Medium/high: existing clients may rely on current status permissiveness; dispute conflicts with release scheduler. | Phase 0 policy/state review; approved dispute lifecycle; RPC deployed before removing direct column privilege. | Client/assigned runner allowed; unrelated account denied; released/confirmed/invalid states denied per policy; simultaneous dispute/release serialized; duplicate request idempotent. |
| 6. Errand row/column authorization | Reconcile the six production policies with source and intended customer/runner behaviors. Remove broad direct financial/lifecycle updates; permit only approved descriptive customer edits if needed. Keep lifecycle changes in RPCs. | New forward migration for policies and any column ACLs; source reference [20261129130000_preserve_customer_runner_capabilities.sql](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql); current routes and customer forms. | High: legitimate marketplace/customer flows can be denied; row policy does not constrain columns. | Phase 0; product-approved editability/state table; Phase 2–5 RPC/API designs. | Role matrix for client, runner, other authenticated, anon, service role. Attempt every protected-field mutation directly and through API; only approved RPC paths succeed. |
| 7. Constraints and ledger protections | Add only evidence-supported unique/check/FK constraints and immutable-column/status-transition controls; no assumed wallet equation. | New forward migration(s); compare existing schema in [20260718111426_remote_schema.sql](supabase/migrations/20260718111426_remote_schema.sql), [20260826_sprint6_atomic_errand_creation.sql](supabase/migrations/20260826_sprint6_atomic_errand_creation.sql), [20260829_sprint6_transaction_ownership.sql](supabase/migrations/20260829_sprint6_transaction_ownership.sql), [20260909_sprint6_paystack_wallet_funding.sql](supabase/migrations/20260909_sprint6_paystack_wallet_funding.sql). | High if historical rows violate constraints. | Phase 0 data-quality inventory; wallet semantics decision; migration rehearsals. | Validate uniqueness and row distributions in staging; existing-row validation; test allowed status transitions and rejected financial-column edits. |
| 8. Reduce remaining service-role grants | Remove direct status/escrow update and transaction insert only after corresponding APIs use RPCs. Retain direct SELECT unless read path changes. | New forward ACL migration; app files from Phases 4–5. | Medium: order-dependent; premature revocation causes endpoints to fail. | Phases 4–5 deployed and observed; staged ACL rehearsal. | Verify direct operations fail as intended while all API paths and jobs succeed; check function owner grants separately. |
| 9. Production rollout and monitoring | Apply reviewed forward migrations in controlled order, observe errors, reconcile pending payments/disputes, and keep rollback plan ready. | Approved migration artifacts only; existing API deployment/config remains in place. | High/critical due to money movement. | All previous phases accepted; backup/PITR and maintenance window; finance/support coverage. | Post-deploy read-only catalog verification, API health and logs, synthetic non-financial smoke tests, monitored transaction/escrow exception reports. |

### Migration-history rule

Do not run the missing repository migration IDs by themselves and do not assume
the 11 production history rows represent the full live schema. First compare
the current database objects and exact deployed function bodies with source.
Create a new, clearly versioned forward migration for approved differences;
record the reconciliation and preserve any necessary compatibility overload
until consumers are known.

## 10. Risk assessment and rollback strategy

| Risk | Severity | Mitigation / rollback |
|---|---|---|
| Premature `anon`/`authenticated` revocation breaks an uninspected direct client | High | Confirm external consumers and test all user flows in staging. Revoke in a standalone reversible grant migration; rollback by restoring only the confirmed required grants/policies, not blanket access. |
| Removing service-role privileges breaks API paths | High | Apply phased ACL changes only after replacing direct writes. Keep service-role SELECT, required limited INSERT/UPDATE and RPC EXECUTE until verified. Validate with staging API probes and structured logs. |
| Replaying missing historical migrations duplicates or damages schema | Critical | Never replay by history gap alone. Use schema comparison and new forward migrations; rehearse on a production-like restore. |
| RPC overload/signature mismatch or PostgREST schema cache | High | Record exact overloads and callers. Deploy compatible database function first, refresh/reload schema cache as approved, then API. Keep rollback-compatible overload where safe; never silently drop unknown signatures. |
| Escrow fix rejects legacy rows or calculates differently | Critical | Precompute exceptions read-only; agree on handling with finance/support. Do not auto-correct balances. Deploy under controlled window with rollback readiness. |
| Function owner/RLS bypass assumptions are wrong | High | Capture deployed owner, role attributes, RLS FORCE flags and ACLs. Verify in staging using service-role and function invoker/owner paths. |
| Paystack webhook/reconciliation marks provider outcome incorrectly | Critical | Preserve raw-body signature verification; use reference/amount/currency binding, idempotent RPC transitions, retries and audit logs. Do not infer failed from timeout or age alone. |
| Migration rollback cannot reverse committed financial side effects | Critical | Prefer expand/contract migrations and backward-compatible function changes. Roll back code/function definition only when safe; never reverse wallet/ledger state automatically. Use approved recovery procedures based on ledger/provider evidence. |
| Broad function owner retains substantial power | High | Keep SECURITY DEFINER source hardened and execute restricted. Consider separate owner only after explicit RLS/bypass design; no role/ownership change during ACL cleanup. |

### Rollback principles

- Take/verify Supabase point-in-time recovery availability and transaction
  backups before production migration.
- Use additive or replacement function rollout before privilege revocation.
- Keep a previous compatible function definition and API release available
  where rollback will not repeat a financial mutation.
- ACL rollback should restore the minimum known required privilege only.
- Do not delete/rewrite financial rows or issue refunds as an automatic rollback.
- Use idempotency keys and provider references to determine whether a
  transaction already settled.
- Pause the affected payment/escrow operation if an inconsistency is detected;
  escalate for finance-led reconciliation rather than continuing uncertain
  writes.

## 11. Test and acceptance criteria

All future database-mutating integration tests must run only against isolated
local or staging Supabase projects with disposable fixtures, never production.
The current request did not run tests.

### Permission and RLS tests

- `anon` cannot SELECT/INSERT/UPDATE/DELETE/TRUNCATE financial tables or execute
  financial RPCs.
- `authenticated` cannot directly write wallet, transaction, or protected
  errand columns; direct SELECT is denied unless intentionally retained and
  scoped by RLS.
- User direct reads, if retained, return only the user's allowed rows.
- `service_role` retains only documented direct API permissions and approved
  RPC execute rights; destructive privileges are absent.
- Function owner can perform required function-body DML without accidental
  forced-RLS failures; SECURITY DEFINER has fixed empty `search_path`.
- Customer/runner direct UPDATE attempts cannot change `price`,
  `payout_amount`, `client_id`, `assigned_runner_id`, `escrow_status`, or
  `status`.

### RPC and financial integrity tests

- `create_errand_atomic`: valid 8-argument request; balance shortage; invalid
  fractional/nonpositive price; missing required fields; same-key identical
  retry; same-key different payload; concurrent duplicate; 80/20 calculation.
- `credit_paystack_wallet_atomic`: wrong user/reference/amount/provider/type,
  pending-only transition, completed retry, failed-state rejection, concurrent
  duplicate credit, and transaction rollback.
- `release_escrow_atomic`: non-owner, invalid lifecycle, no runner, wrong price
  or persisted payout, insufficient escrow, missing/mismatched escrow-lock
  ledger record, duplicate key, repeat after success, concurrent release and
  rollback.
- `accept_errand_atomic`: unverified/unapproved/unavailable runner, already
  active runner, competing acceptance, stale errand state, assigned timestamp.
- `complete_errand_atomic`: non-assigned runner, wrong status/escrow state,
  concurrent completion and successful one-way transition.
- Dispute RPC: ownership, permitted lifecycle/escrow states, idempotent repeat,
  release race, no protected-field mutation.
- Assert atomicity by reading wallet, transaction and errand state before and
  after each failed call; no partial mutation may remain.
- Do not invent an assertion for the relationship among
  `balance`, `available_balance`, `pending_balance`, and `escrow_balance` until
  their accounting meanings are approved.

### Paystack tests

- Exact NGN initialization and webhook/verification currency check.
- Decimal-to-kobo boundary tests, safe-integer/maximum bounds and exact
  provider-vs-ledger amount.
- Server-generated unique references; client-provided reference ignored.
- Signed raw-body webhook acceptance; invalid, missing, altered and malformed
  signature rejection.
- Duplicate/reordered charge-success events; verify/webhook race; same
  reference wrong user, provider or amount.
- Initialization failure with successful and failed status update; abandoned
  pending payment reconciliation; timeout where provider outcome is unknown.
- Failed/expired state cannot later be credited without provider verification
  and an explicitly allowed transition.

### End-to-end acceptance

- Customer can create, view, fund wallet, view transactions, edit only approved
  non-financial details, and see escrow state through the existing website/API.
- Runner can view available/assigned errands, accept, complete, and open an
  allowed dispute through the existing API.
- A user cannot read another user's wallet/transactions or alter another
  user's errand.
- Dashboard/admin operations still work using server authorization.
- Existing production service-role secret remains server-only and is never
  logged, returned, or embedded in client bundles.

## 12. Parallel customer frontend roadmap

Frontend progress can proceed in the existing Next.js website using mock
responses or documented API contracts while database work is reviewed.
Do not connect the browser directly to financial tables to unblock UI delivery.

| Workstream | Existing files / likely additions | Safe parallel approach and dependency |
|---|---|---|
| Customer dashboard shell | [`apps/website/app/customer/page.tsx`](apps/website/app/customer/page.tsx), existing customer layout/auth components | Extend information architecture and loading/empty/error states with typed mock data. Existing page currently renders errand form and profile controls; wallet widgets are not yet present. |
| Wallet overview | Existing customer workspace; add UI components and an Express API read contract | Build against fixture data and an API DTO for available/pending/escrow fields only after accounting meanings are approved. Do not derive display balances from assumed arithmetic. |
| Fund wallet | Existing API route [`services/api/routes/paystack.js`](services/api/routes/paystack.js); website customer pages/components | Build amount entry, redirect/authorization state, pending/success/failure/abandoned UI with a mocked adapter. Integrate with real initialize/verify endpoints after NGN/minor-unit and retry semantics are approved. |
| Transaction history | Existing API has authenticated user transaction list in [`services/api/routes/errands.js`](services/api/routes/errands.js); website has no direct financial table call | Define paginated/filterable API contract and UI using sanitized mock ledger records. Ensure no user ID is trusted from the browser; API derives identity from token. |
| Errand checkout | [`apps/website/app/customer/errand-form.tsx`](apps/website/app/customer/errand-form.tsx), [`lib/customer-errand-submission.ts`](apps/website/lib/customer-errand-submission.ts) | Continue form validation, price summary, stable idempotency UI, and mocked preflight response. Display ₦5,000 total, ₦4,000 runner payout, ₦1,000 ERS commission only as approved business copy; never calculate final persisted payout client-side. |
| Escrow status | Customer and runner pages under `apps/website/app/customer` and `apps/website/app/runner` | Implement status timeline against a typed API response and fixture state transitions. API/RPC remains the authority; frontend status is display-only. |
| Account settings | Existing [`apps/website/app/customer/profile-form.tsx`](apps/website/app/customer/profile-form.tsx) and customer profile APIs | Continue profile-only settings independently. Keep financial and identity-sensitive server/client boundaries intact. |
| Contract coordination | Add API types/tests only when implementation is approved | Document stable request/response, error codes, pagination, idempotency and retry contracts before connecting widgets to live data. Preserve current Next.js-to-Express-to-Supabase topology. |

Suggested parallel ordering: customer dashboard shell, mock wallet/history
widgets, checkout presentation, escrow timeline, and account settings can proceed
while Phases 0–5 are reviewed. Live funding and state-changing integrations
should wait for their matching backend acceptance gates—not for unrelated
frontend work to stop.

## 13. Decisions requiring approval

1. Confirm no third-party or operational consumer depends on direct
   `anon`/`authenticated` financial-table access. In particular, determine
   whether the production customer/runner errand RLS policies represent any
   still-supported direct client.
2. Approve removal of authenticated SELECT as well as all direct writes, or
   specify exactly which direct reads should remain and their RLS/column scope.
3. Approve direct service-role grant reductions, including removing TRUNCATE,
   DELETE, REFERENCES, TRIGGER and MAINTAIN, after test-vs-production use is
   separated.
4. Provide exact production signatures, body definitions/hashes, owners,
   `proconfig`, execute ACLs, overloads and dependencies for all five RPCs;
   confirm `accept_errand_atomic` and `complete_errand_atomic` live state.
5. Decide how to reconcile the production seven-argument errand function with
   the eight-argument API/source without breaking unknown callers.
6. Define accounting semantics for `balance`, `available_balance`,
   `pending_balance`, and `escrow_balance`, including how ERS commission is
   represented and how multiple errand escrows aggregate.
7. Approve disposition for legacy errands whose `payout_amount`, price,
   escrow coverage, or lock ledger do not satisfy the intended invariant.
8. Approve permitted dispute lifecycle states, customer/runner eligibility,
   repeated-request behavior and whether an errand event/audit entry is
   required.
9. Approve whole-naira versus fractional-naira Paystack funding, explicit NGN
   handling, minimum/maximum amounts, pending-payment expiry window and
   provider reconciliation policy.
10. Confirm operational owner role strategy for SECURITY DEFINER functions,
    especially whether existing `postgres` ownership is intentional and how
    RLS non-forced/bypass behavior is controlled.
11. Confirm the production history reconciliation process and who signs off on
    a new forward migration instead of replaying absent historical IDs.
12. Approve any customer-facing wallet field display and transaction status
    semantics so frontend labels do not imply unverified accounting meanings.

## Source references reviewed

- [Permission dependency audit](ERS_FINANCIAL_DATABASE_PERMISSION_DEPENDENCY_AUDIT.md)
- [Express Supabase client](services/api/supabase.js)
- [Express authentication](services/api/modules/protect/authenticate.js),
  [auth lookup](services/api/modules/protect/authService.js), and
  [authorization](services/api/modules/protect/authorize.js)
- [Errand routes](services/api/routes/errands.js), [Paystack routes](services/api/routes/paystack.js),
  [escrow scheduler](services/api/jobs/escrow.js), and
  [customer errand proxy](apps/website/lib/customer-errand-submission.ts)
- [Latest create errand source](supabase/migrations/20261129120500_extend_atomic_errand_creation_fields.sql)
- [Latest escrow release source](supabase/migrations/20260910_fix_release_escrow_atomic.sql)
- [Paystack credit source](supabase/migrations/20260909_sprint6_paystack_wallet_funding.sql)
- [Accept errand source](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql)
- [Complete errand source](supabase/migrations/20260903_sprint6_errand_status_lifecycle.sql)
- [Base financial schema](supabase/migrations/20260718111426_remote_schema.sql)
- [Wallet/errand RLS source](supabase/migrations/20260730_sprint5_security_rls.sql)
  and [latest errand visibility source](supabase/migrations/20261129130000_preserve_customer_runner_capabilities.sql)
