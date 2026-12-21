# Cloudflare clean staging (migration)

## Resources
- Git branch: `migration/cloudflare-clean-staging`
- Cloudflare Pages preview project: `bugichugi-pos-preview`
- Preview branch allowlist: `migration/cloudflare-clean-staging`
- Production Pages deployments: disabled
- Staging Worker: `bugichugi-pos-clean-staging-api`
- Staging D1: `bugichugi-pos-clean-staging` (`3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`)

## Environment isolation
- Cloudflare Pages preview builds use the Cloudflare/D1 AuthContext and Pages Function `/api/*` proxy.
- Vercel builds select the Firebase AuthContext/AuthPages compatibility modules by default (`VERCEL_ENV` is set by Vercel). The existing Firebase production backend remains the production path until a separately approved and acceptance-tested cutover.
- The Vercel project is not deployed by this migration workflow. Do not infer production readiness from a passing Cloudflare preview.
- The Cloudflare Pages project has `production_deployments_enabled=false`; only the authorized migration branch is allowlisted for preview builds.
- Public registration remains disabled on the staging Worker.

## Data safety
- The clean D1 database was created separately and contains no imported Firebase production or staging business data.
- D1 migrations `0001` through `0016` are applied on the staging database.
- A D1 SQL export was completed before applying migrations `0012` through `0016`.
- Firebase legacy files and data remain intact. No destructive migration or production Firebase mutation is part of this work.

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
