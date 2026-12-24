# ERS Website

This Next.js application is part of the ERS pnpm monorepo. The initial import is based on
`wankyzone/ers-website@839d3c293568c04b31583c66f595d5f30055ad7d`.

## Commands

Run commands from the monorepo root:

```bash
pnpm --filter @ers/website dev
pnpm --filter @ers/website build
pnpm --filter @ers/website lint
pnpm --filter @ers/website typecheck
pnpm --filter @ers/website test
pnpm --filter @ers/website test:e2e
```

## Local browser E2E tests

Install the Playwright Chromium browser once with
`pnpm --filter @ers/website exec playwright install chromium`. Docker must be
available. Run `pnpm --filter @ers/website test:e2e` to create a disposable
Supabase project using a temporary configuration, apply the repository
migrations, enable email confirmations, start the website with local-only
credentials, run the browser tests, and stop the project with its data volumes
removed. The shared `supabase/config.toml` is not changed.

The test runner captures Supabase CLI output, uses the temporary project's
loopback API URL and keys, and creates only `example.test` accounts. It copies
the website to a temporary directory without `.env` files, including
`apps/website/.env.local`. Inbucket mail, verification links, passwords, and
cookies are not printed or saved as Playwright artifacts. No real email is
sent. If the run is forcibly terminated before cleanup, stop only its
`ers-e2e-*` Supabase project with
`pnpm exec supabase stop --project-id <project-id> --no-backup`; do not use
`--all`.

For a monorepo deployment, use `apps/website` as the Vercel Root Directory,
install from the repository root with `pnpm install --frozen-lockfile`, and
build the website with `pnpm --filter @ers/website build`.

## Environment variables

The website's legacy waitlist administration is disabled unless the server-only
`ERS_WAITLIST_ADMIN_ENABLED` variable is exactly `true`. Set it before building
or deploying; changing it requires a new deployment. If explicitly enabled, the
admin also requires the server-only `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`, and
`SUPABASE_SERVICE_ROLE_KEY`, plus the public Supabase URL
`NEXT_PUBLIC_SUPABASE_URL`. The service-role key and admin credentials must
never be exposed to client-side code. Enabling this legacy admin requires an
explicit security decision and separate environment-specific configuration.

Customer authentication uses `NEXT_PUBLIC_SUPABASE_URL` and
`NEXT_PUBLIC_SUPABASE_ANON_KEY` through Supabase SSR browser, server, and proxy
clients. Configure Supabase Auth email/password signup, email confirmation,
password recovery, and the site's `/auth/callback` redirect URL in the
appropriate Supabase project. Preview deployments must use an isolated
non-production project. The customer identity migration under
`apps/website/supabase/migrations/` is a review artifact and has not been run;
reconcile and approve it through the central database migration process before
enabling customer authentication.

Customer errand creation requires the server-only `ERS_API_BASE_URL`, set to
the Express API origin. The website authenticates the customer server-side and
forwards the verified Supabase access token to `POST /api/errands`; the token is
never sent to browser code. The API validates the request and price before the
existing atomic wallet/escrow operation. The root migration
`supabase/migrations/20261129120500_extend_atomic_errand_creation_fields.sql`
must be reviewed and applied through the central database migration process
before creating errands; it has not been executed.

`RESEND_API_KEY` is referenced by retained waitlist email code; the public
waitlist signup route is disabled, so that email delivery is not part of the
current website behavior.

Preview metadata relies on Vercel's system environment variables `VERCEL_ENV`
and `VERCEL_URL`. Keep Vercel system environment variables enabled. Only
`VERCEL_ENV=production` enables indexing and the production sitemap; Preview
and local environments are non-indexable. Preview metadata uses its deployment
host when `VERCEL_URL` is available and otherwise falls back to localhost.

The site applies baseline response headers, with HSTS limited to Production.
A Content Security Policy is intentionally not enabled yet: the current Google
Analytics integration injects third-party scripts and an inline bootstrap. A
strict policy needs nonce-aware integration and browser validation; do not
weaken it with an unreviewed `unsafe-inline` policy.

## Waitlist administration

The imported `/admin` dashboard is a standalone waitlist administration tool. It remains separate
from `apps/admin`. When disabled, `/admin` returns 404 and its login, listing, and export APIs
return 503 without accessing waitlist data. Logout remains available to clear any existing
browser session.

The waitlist/referral API and email source are retained as imported. The waitlist SQL files under
`supabase/migrations/` are source artifacts for reconciliation only; they are not part of the
central active migration stream and must not be run from this app.

## Product and deployment status

The public waitlist page is disabled and the public submission endpoint returns `410 Gone`.
The waitlist administration, referral, email, and database migration artifacts remain for
controlled review. Customer signup, sign-in, email verification, password recovery, a protected
profile dashboard, and a freeform errand creation form are implemented, subject to the required
Supabase configuration, approved database migrations, and `ERS_API_BASE_URL`. Customer and Runner
workspace layouts revalidate verified account capabilities server-side; `/workspace` routes an
authorized account or renders a distinct access, profile, or service-unavailable state. Runner
workspace access requires the approved-runner capability; runner application and onboarding web
journeys are not implemented here.

Preview environments must use an isolated non-production Supabase project. Never configure
Preview to write to Production Supabase.

No Vercel project or Preview deployment is configured by this repository. Before Preview,
create and protect the separately approved Vercel project, verify the `apps/website` root and
Preview/Production environment separation, and confirm the isolated non-production Supabase
resources. Do not attach the Production domain until cutover approval.

## Source configuration notes

- The website uses the existing ERS logo image for Open Graph previews. The source did not include
  dedicated Open Graph or Apple touch icon assets.
- The source-provided Lagos map asset has a leading space in its filename. It is preserved as-is
  and is not referenced by the imported pages.
- Tailwind 4 theme tokens are expressed in `app/globals.css`; the standalone repository's legacy
  Tailwind config files are not used by this workspace.
