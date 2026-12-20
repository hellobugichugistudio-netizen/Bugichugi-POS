# Cloudflare clean staging (migration)

This branch starts a clean Cloudflare backend for Bugichugi POS. It does not import Firebase staging or production data.

## Resources
- Cloudflare D1: `bugichugi-pos-clean-staging` (APAC)
- Database ID: `3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`
- Git branch: `migration/cloudflare-clean-staging`

## Scope
- Keep the current Cloudflare Pages frontend.
- Add one Cloudflare Worker API backed by this D1 database.
- Keep browser offline data in IndexedDB.
- Do not enable R2, paid Workers plans, Firebase Blaze, or production changes.

## Data model
The initial schema keeps common tenant records in `business_records` to avoid creating a large table for every POS feature. Orders, payment ledger, users, memberships, sessions, sync idempotency, and audit events have dedicated tables.

Financial amounts are stored as integer minor units (poisha for BDT). Client-supplied payment status must never be treated as verified.

## Frontend transport groundwork
- Added `src/services/cloudflareTransport.ts` with isolated login/register/me/logout helpers and an `apiRequest` transport adapter. It is deliberately not registered in `AuthContext` yet because the existing login, onboarding, workspace and admin flows still depend on Firebase and the Worker does not implement their complete contracts.

## Local Worker tests
- Added `tests/cloudflare_worker.test.mjs` for health, disabled registration, unknown routes and CORS behavior.
- Added `npm run test:worker` and a GitHub Actions workflow. The workflow has not yet reported a run; do not treat the tests as passed until CI executes successfully.

## Worker endpoint
- `https://bugichugi-pos-clean-staging-api.hello-bugichugistudio.workers.dev`
- Public registration is disabled by default until the staging onboarding flow and abuse controls are ready. Set `ALLOW_PUBLIC_REGISTRATION=true` only after those controls are verified.
- The current Worker is an initial API slice, not a complete POS backend. Orders, authoritative settlement, sync replay, public catalog, platform administration, and Firebase removal are not implemented yet.

## Status
- [x] Clean migration branch created
- [x] Empty D1 database created
- [x] Schema applied and verified
- [x] Initial Worker API deployed (health, email/password auth endpoints, tenant-scoped records API); runtime smoke test and security hardening still pending
- [ ] Frontend transport switched on staging branch (isolated client added; AuthContext still uses Firebase until full auth mapping is ready)
- [ ] Existing POS feature regression tests pass
- [ ] Preview deployed and smoke-tested

Do not merge to `main` or change production until the staging acceptance tests pass.
