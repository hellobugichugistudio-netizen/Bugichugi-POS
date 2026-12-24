# Cloudflare clean staging (historical migration record)

> 2026-12-22 decision: BUGICHUGI POS is Cloudflare-only. Firebase is no longer an approved application backend. The Vite build now selects the Cloudflare AuthContext/AuthPages for every deployment target; Firebase compatibility files are not selected by any build. Legacy files are retained temporarily as migration/test archive only and are not a deploy target.

## Resources
- Git branch: `migration/cloudflare-clean-staging`
- Cloudflare Pages preview project: `bugichugi-pos-preview`
- Preview branch allowlist: `migration/cloudflare-clean-staging`
- Production Pages deployments: disabled
- Staging Worker: `bugichugi-pos-clean-staging-api`
- Staging D1: `bugichugi-pos-clean-staging` (`3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`)

## Environment isolation
- Cloudflare Pages preview builds use the Cloudflare/D1 AuthContext and Pages Function `/api/*` proxy.
- Every build target selects the Cloudflare AuthContext/AuthPages and Cloudflare Workers + D1 transport. `VERCEL_ENV` no longer selects Firebase.
- The Vercel project is not deployed by this migration workflow. Do not infer production readiness from a passing Cloudflare preview.
- The Cloudflare Pages project has `production_deployments_enabled=false`; only the authorized migration branch is allowlisted for preview builds.
- Public registration remains disabled on the staging Worker.

## Data safety
- The clean D1 database was created separately and contains no imported Firebase production or staging business data.
- D1 migrations `0001` through `0016` are applied on the staging database.
- A D1 SQL export was completed before applying migrations `0012` through `0016`.
- Existing Firebase files/data are not connected to the active POS application. No Firebase deploy or data import is part of the Cloudflare-only release path; legacy source is temporarily retained only as a rollback/test archive.

## Implemented staging backend scope
- Tenant-scoped authentication and records, workspace membership, POS orders and payment settlement primitives.
- Universal catalog and stock ledger, supplier purchase/payment records, expenses and cash ledger, cash accounts/daily closing, customer refunds, bank statement import/matching/review.
- Role dashboards and business-template readiness are covered by regression tests.
- The Worker is still not a claim that every business template or workflow is production-ready. Remaining roadmap items include partial/split bank matching, reconciliation period locks, a dedicated audit-review surface, authenticated end-to-end workspace acceptance, and further template-specific acceptance.

## Latest verified staging release
- Worker version `31`, deployed at 100% to `bugichugi-pos-clean-staging-api`.
- Source commit: `f34a6ccecff26be4be248977d28d5505f1f867f4`.
- D1 migrations `0012`–`0016` applied and migration table/indexes verified.
- Post-deploy smoke checks passed: Worker health/D1 binding, unauthenticated route protection, payment-settlement authentication, registration disabled, Pages `/api/health` proxy, and preview CORS.
- The preview deployment is a staging environment only; no production Cloudflare Worker/D1 resources are provisioned in this account yet.
