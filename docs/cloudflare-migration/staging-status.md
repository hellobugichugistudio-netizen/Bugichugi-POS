# Cloudflare staging migration status

Last updated: 2026-12-20

## Scope and safety

- Active branch: `migration/cloudflare-clean-staging`.
- Production Worker `bugchugipos`, production Firebase project `gen-lang-client-0999744249`, production Pages project/configuration and production data were not modified.
- Preview Pages project: `bugichugi-pos-preview`. Its preview branch filter is restricted to this migration branch and its own production deployments are disabled. The preview project's production environment values were preserved unchanged.
- Clean staging D1: `bugichugi-pos-clean-staging` (`3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`).
- Staging Worker: `bugichugi-pos-clean-staging-api`, version 13, deployment ID `b7a6d220-7003-4050-9cf8-b1bd372b7f95`.
- Pages preview alias: `https://migration-cloudflare-clean-s.bugichugi-pos-preview.pages.dev`.
- Preview build variables: `VITE_CLOUDFLARE_API_URL` points to the same-origin preview alias; Pages Function runtime variable `CLOUDFLARE_API_URL` points to the staging Worker. The old `VITE_FIREBASE_ENV` preview variable was removed.
- `ALLOW_PUBLIC_REGISTRATION=false` remains set on the Worker.
- `GOOGLE_CLIENT_ID`, `VITE_GOOGLE_CLIENT_ID`, and `STAGING_BOOTSTRAP_TOKEN` are not configured yet.
- Workers Traces remain disabled; previous logs/observability settings were preserved.
- No R2, paid upgrade, Firebase Blaze upgrade or billing activation.

## Staging architecture

- Cloudflare Pages hosts the frontend.
- Pages Function `functions/api/[[path]].ts` proxies `/api/*` to the staging Worker, keeping browser cookies same-origin.
- Worker uses the existing D1 binding.
- Browser sessions use Secure, HttpOnly, SameSite=Lax cookies; raw tokens are not returned to browser-origin requests.
- IndexedDB stores remain intact: `catalog_snapshots`, `local_orders`, `sync_queue`.
- No Firebase data was imported.

## D1 state

- Migrations `0001` through `0009` are applied.
- Last live query: users 0, businesses 0, orders 0, payment ledger 0, sessions 0, invitations 0, OIDC nonces 5.
- The five OIDC nonce rows were created by read-only preview smoke tests; they contain only short-lived challenge hashes and expire after five minutes. No customer, business, order or payment data exists in staging.
- Automated Worker integration tests use isolated in-memory SQLite databases, not the staging D1.

## Verification

- Worker API + SQLite integration tests: **28 passed, 0 failed** on commit `16e60f3e2f9722b7f201e6589d053f7e3b244b23`.
- Staging smoke passed on commit `67d8f531b28f40b459c12e14b69c0d14007fc043` before Worker version 14 was deployed. A post-deployment smoke run is pending.
- Pages Proxy Smoke passed on commit `67d8f531b28f40b459c12e14b69c0d14007fc043`: `/api/health` and D1-backed Google nonce endpoint through the Pages Function.
- Pages preview deployment `6f003e64-9834-42e0-9bf0-797413a7dc27` completed successfully for commit `81fc7b6ca97ec461540294d31809e53b4965f8c0`.
- Cloud Functions TypeScript check passed on the latest CI run. Full frontend lint/test/build and the runtime dependency scan are still running in the latest CI run; do not treat the full CI gate as passed yet.
- Authenticated browser E2E is blocked until staging Google OAuth and first-owner bootstrap configuration are supplied.

## Phase status

| Phase | Status | Evidence / remaining work |
|---|---|---|
| 1. Auth & workspace | PARTIAL | Worker email/password, Google OIDC verifier, nonce, HttpOnly cookie sessions, workspace RBAC/invitations and private bootstrap exist. Missing staging OAuth client ID and bootstrap secret; recovery email delivery and real Workers Free CPU profiling remain. |
| 2. POS bootstrap | COMPLETE (API) | Tenant-filtered `GET /api/pos/bootstrap`, empty-workspace response and membership isolation are covered by Worker tests. Browser initialization still awaits Phase 7/8 acceptance. |
| 3. CRUD APIs | PARTIAL | Generic versioned tenant records plus route-specific products, categories, inventory, customers, suppliers, purchases, staff, tables, settings, expenses, backup/restore. Dedicated reports and full parity/regression for every old Firestore operation remain. |
| 4. Orders & kitchen | PARTIAL | Server-priced order creation, idempotency, stock/table transaction, kitchen status state machine and sync replay tests pass. Some held/edit/cancel/delivery workflows and browser synchronization need parity QA. |
| 5. Payment settlement | PARTIAL | Server-authoritative partial/full settlement, ledger, cash change, duplicate retry and audit tests pass. Settlement remains fail-closed until verified Google identity is configured; refund ledger reversal policy and frontend payment E2E remain. |
| 6. Offline replay | PARTIAL | IndexedDB stores retained; Worker replay supports create-order, kitchen status and settlement; exponential retry and pending offline tender implemented. Browser reload/reconnect/conflict recovery acceptance remains. |
| 7. Frontend migration | PARTIAL | Cloudflare AuthContext/AuthPages/guards, API transport, Pages proxy, universal business records and settlement client migrated. Legacy Firebase files remain isolated for rollback; full frontend CI/runtime import scan and all journey parity still pending. |
| 8. Pages preview & QA | PARTIAL | Preview deployment and direct Worker/Pages proxy smoke pass. Authenticated browser E2E and final full CI are blocked by missing OAuth/bootstrap configuration and in-progress CI. |

## Free-tier and security review

- No paid service or billing setting was enabled.
- Worker PBKDF2 uses 120,000 iterations; the actual 10 ms Workers Free CPU ceiling has not been benchmarked in a live request. This must be measured before public rollout.
- D1 query volume and Worker subrequests have not been load-tested. Free-tier quotas are finite; no unlimited-usage claim is made.
- Passwords and session tokens are never stored in plaintext in D1. Browser sessions use HttpOnly cookies; mutating cookie-authenticated requests require an allowlisted Origin.
- Tenant membership is checked server-side for each protected request.
- Payment endpoints fail closed for unverified identity and never accept client-authoritative paid totals.
- The active runtime import-graph scan is being added to CI; legacy Firebase source and package dependency remain intentionally retained until preview acceptance and separate removal approval.

## Manual staging actions still required

1. Create a staging-only Google OAuth Web client (not in the production Firebase project). Set Worker variable `GOOGLE_CLIENT_ID` and Pages preview build variable `VITE_GOOGLE_CLIENT_ID`; authorized JS origin must be the stable Pages preview alias above.
2. Set a strong one-time Worker Secret `STAGING_BOOTSTRAP_TOKEN`, create the first owner through `POST /api/auth/bootstrap`, then remove the secret.
3. Run authenticated browser journeys for Google/password login, workspace selection, staff invitation, POS bootstrap, CRUD, order/kitchen, settlement, offline reload/replay and logout.
4. Complete full CI, live Workers Free CPU profiling and report the final acceptance results.

No production merge or deployment has occurred.
