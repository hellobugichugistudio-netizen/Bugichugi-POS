# Cloudflare staging migration status

Last updated: 2026-12-20

## Scope and safety

- Work branch: `migration/cloudflare-clean-staging`.
- Production branch, production Worker, production Firebase project and production data were not changed.
- Clean staging D1: `bugichugi-pos-clean-staging` (`3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`).
- Staging Worker: `bugichugi-pos-clean-staging-api`.
- Public registration remains disabled (`ALLOW_PUBLIC_REGISTRATION=false`). A separate one-time staging bootstrap is available only when the `STAGING_BOOTSTRAP_TOKEN` Worker secret is configured.
- Workers Traces remain disabled; existing observability/log settings were preserved.
- No R2, paid upgrade, Firebase Blaze upgrade or billing activation.

## Deployed backend

- Latest Worker deployment ID: `4648dff923f2457da772b367c8db91de`.
- Deployment uses the existing D1 binding and preview CORS allowlist.
- Deployed routes include auth/workspaces, bootstrap, generic tenant-scoped records, menu/categories/tables, atomic table transfer, ingredient CRUD/adjustment, suppliers and supplier payments, purchase order create/receive/return, staff invitations, membership management, one-time private staging bootstrap, order creation, kitchen status, sync replay, manual settlement, payment history, and refund/void.
- Password hashes use salted PBKDF2-SHA-256; digest comparison is constant-time and iteration parsing is bounded.
- Inactive memberships are excluded from login workspace lists and request authentication.
- Refund/void reverses frozen order stock deductions when requested and releases the dining table; it does not mutate the payment ledger, matching the existing Firebase refund flow.

## D1 state

- Migrations `0001` through `0009` are applied. The invitation-role migration was applied to staging D1 without creating user, business or invitation rows.
- The database contains no imported Firebase records.
- The last verified counts before synthetic test setup were: users 0, businesses 0, orders 0, payment ledger 0, sessions 0.
- Automated Worker integration tests use isolated in-memory SQLite databases, not the staging D1.

## Verification

- Worker API + SQLite integration tests: 25 passed, 0 failed in the run for commit `ad396404108dd856c8071d8a88c3f68c546f3bec`.
- Staging smoke workflow passed on the same commit, but that smoke run preceded deployment `cde60e03912a44248cef069c179c007b`; the latest smoke run preceded Worker deployment `4648dff923f2457da772b367c8db91de`; a post-deployment smoke run is required.
- Existing POS Quality Checks and Bugichugi POS CI passed on commit `382a2b6de1a319ba2fd0fa58dbc03ddc5ee5db58`. Newer changes require their own CI completion.
- Pages preview builds from the migration branch, but its current frontend still uses Firebase Auth. It is not an accepted Cloudflare-native POS preview.

## Remaining blockers

- Google OAuth verification code is implemented and tested, but the staging OAuth client ID is not configured yet; email recovery delivery is also unavailable. Staff invitation create/revoke/accept APIs exist; invitations require manually sharing a one-time token because no email delivery provider is configured.
- PBKDF2 CPU profiling on a real Workers Free invocation (10 ms CPU limit).
- Remaining POS domain workflows and full route-equivalence regression coverage.
- Frontend AuthContext/PosContext/service cutover from Firebase to Cloudflare.
- Pages preview API environment variable and end-to-end authenticated browser QA.
- Settlement identity gate: the Worker requires verified email; no Cloudflare-native verification flow is configured yet.
