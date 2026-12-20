# Cloudflare staging migration status

Last updated: 2026-12-20 (version-17 post-deploy smoke and full CI passed)

## Scope and safety

- Active branch: `migration/cloudflare-clean-staging`.
- Production Worker `bugchugipos`, production Firebase project `gen-lang-client-0999744249`, production Pages project/configuration and production data were not modified.
- Preview Pages project: `bugichugi-pos-preview`. Its preview branch filter is restricted to this migration branch and its own production deployments are disabled. The preview project's production environment values were preserved unchanged.
- Clean staging D1: `bugichugi-pos-clean-staging` (`3a7a84eb-caad-4dbb-912e-37b1a5cb68dc`).
- Staging Worker: `bugichugi-pos-clean-staging-api`, version 17, deployment ID `ffda134e-2bb2-4729-b88f-b49b66fdc787` (latest Worker source commit `eddf9e160587365bc7e1041099ce5b656792fa0e`).
- Pages preview alias: `https://migration-cloudflare-clean-s.bugichugi-pos-preview.pages.dev` (latest deployment `bde3ded8-1e93-4ed8-9d26-6ee521878e58`, commit `7f826b62548447cd79b82d4f67883d60a04ed009`).
- Frontend API base URL is optional in Pages preview: `cloudflareTransport.ts` uses relative `/api/*` requests when `VITE_CLOUDFLARE_API_URL` is unset; the Pages Function runtime variable `CLOUDFLARE_API_URL` proxies to the staging Worker. The old `VITE_FIREBASE_ENV` preview variable was removed.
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

- Migrations `0001` through `0010` are applied and recorded consistently in `d1_migrations`. The existing `0008`/`0009` DDL was verified against checked-in SQL before reconciling migration history. Migration `0010` adds the tenant-scoped `(business_id, created_at DESC, id DESC)` order-history index; `EXPLAIN QUERY PLAN` confirms the new index is used. No customer/business/order data was inserted.
- Last live query after version-17 smoke: users 0, businesses 0, memberships 0, business records 0, orders 0, payment ledger 0, sessions 0, invitations 0, sync operations 0, audit logs 0, inventory deductions 0 and table assignments 0. Only short-lived OIDC nonce hashes and an auth-rate-limit bucket remain from smoke checks; expired nonce hashes are cleaned on subsequent nonce requests.
- D1 database size: 294,912 bytes across 17 tables. No customer, business, order or payment data exists in staging.
- Automated Worker integration tests use isolated in-memory SQLite databases, not the staging D1.

## Verification

- Worker API + SQLite integration tests: **30 passed, 0 failed** on commit `eddf9e160587365bc7e1041099ce5b656792fa0e` (run [50575278139](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50575278139)). This includes 40 distinct products/ingredients in one order and a full server settlement without exceeding D1 bind/batch limits.
- Version-17 staging smoke and Pages Proxy Smoke passed on commit `7f826b62548447cd79b82d4f67883d60a04ed009`: Worker health/D1 binding, Pages same-origin proxy, protected auth/bootstrap/kitchen/order/sync/payment routes returning 401, registration returning 403, and preview CORS passed. Runs [staging smoke](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50575427511) and [Pages proxy smoke](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50575427579). Runs [staging smoke](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50574458156) and [Pages proxy smoke](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50574458226).
- Latest Pages preview deployment `bde3ded8-1e93-4ed8-9d26-6ee521878e58` is `preview` for branch `migration/cloudflare-clean-staging`, commit `7f826b62548447cd79b82d4f67883d60a04ed009`. Stable alias: `https://migration-cloudflare-clean-s.bugichugi-pos-preview.pages.dev`.
- Pages Proxy Smoke passed on commit `7f826b62548447cd79b82d4f67883d60a04ed009`: `/api/health` and D1-backed Google nonce endpoint through the Pages Function.
- Full CI passed on commit `7f826b62548447cd79b82d4f67883d60a04ed009`: runtime import scan found 55 reachable modules with no Firebase imports; TypeScript/ESLint, 48 unit tests, 16 Firestore emulator/rules tests, 4 Vitest files (27/27 tests), and Vite production build passed. Cloud Functions TypeScript check also passed as legacy regression. [CI run](https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/actions/runs/50575427502).
- Worker version 17 is live on the staging Worker; post-version-17 smoke passed.
- Authenticated browser E2E is blocked until staging Google OAuth and first-owner bootstrap configuration are supplied.

## Phase status

| Phase | Status | Evidence / remaining work |
|---|---|---|
| 1. Auth & workspace | PARTIAL | Worker email/password, Google OIDC verifier, nonce, HttpOnly cookie sessions, workspace RBAC/invitations and private bootstrap exist. Missing staging OAuth client ID and bootstrap secret; recovery email delivery and real Workers Free CPU profiling remain. |
| 2. POS bootstrap | COMPLETE (API) | Tenant-filtered `GET /api/pos/bootstrap`, empty-workspace response and membership isolation are covered by Worker tests. Browser initialization still awaits Phase 7/8 acceptance. |
| 3. CRUD APIs | PARTIAL | Generic versioned tenant records plus route-specific products, categories, inventory, customers, suppliers, purchases, staff, tables, settings, expenses, backup/restore and paginated tenant order-history API for finance reports. Full parity/regression for every old Firestore operation remains. |
| 4. Orders & kitchen | PARTIAL | Server-priced order creation, idempotency, bulk stock deductions, table transaction, kitchen status state machine and sync replay tests pass. Some held/edit/cancel/delivery workflows and browser synchronization need parity QA. |
| 5. Payment settlement | PARTIAL | Server-authoritative partial/full settlement, ledger, cash change, duplicate retry and audit tests pass, including a 40-item multi-product order. Settlement remains fail-closed until verified Google identity is configured; authenticated frontend payment E2E remains. Legacy refund/void changes order/stock/table/audit state but does not move money or reverse ledger entries. |
| 6. Offline replay | PARTIAL | IndexedDB stores retained; Worker replay supports create-order, kitchen status and settlement; exponential retry and pending offline tender implemented. Browser reload/reconnect/conflict recovery acceptance remains. |
| 7. Frontend migration | PARTIAL | Cloudflare AuthContext/AuthPages/guards, API transport, same-origin Pages fallback/proxy, universal business records and settlement client migrated. Runtime import scan passed (55 modules, zero Firebase imports). Legacy Firebase files remain isolated for rollback; authenticated journey parity is not yet browser-verified. |
| 8. Pages preview & QA | PARTIAL | Latest preview deployed; Worker v17 health, D1 binding, protected endpoints, registration-off, CORS and Pages proxy smoke pass; full CI passes. Authenticated browser E2E remains blocked by missing staging OAuth/bootstrap configuration. |

## Free-tier and security review

- No paid service or billing setting was enabled.
- Workers Free currently documents 100,000 requests/day, 10 ms CPU/request and 50 subrequests/request. D1 Free documents 500 MB per database, 5 GB total account storage, 5 million rows read/day, 100,000 rows written/day and 50 queries per Worker invocation.
- Order creation and settlement now use bounded JSON-backed D1 version guards and a single bulk inventory-deduction statement; a 40-line-item regression test passes. Order history uses an indexed cursor query.
- Worker PBKDF2 uses 120,000 iterations; the actual 10 ms Workers Free CPU ceiling has not been benchmarked in a live password-login request. This must be measured before public rollout.
- D1 query volume and Worker subrequests have not been load-tested. Free-tier quotas are finite; no unlimited-usage claim is made.
- Passwords and session tokens are never stored in plaintext in D1. Browser sessions use HttpOnly cookies; mutating cookie-authenticated requests require an allowlisted Origin.
- Tenant membership is checked server-side for each protected request.
- Payment endpoints fail closed for unverified identity and never accept client-authoritative paid totals.
- The active runtime import-graph scan is enforced in CI and passed: 55 reachable frontend modules, zero Firebase package imports. Legacy Firebase source and dependency remain intentionally retained for rollback/regression until preview acceptance and a separate removal decision.

## Manual staging actions still required

1. Create a staging-only Google OAuth Web client (not a Firebase project). Set Worker variable `GOOGLE_CLIENT_ID` and Pages preview build variable `VITE_GOOGLE_CLIENT_ID`; add the stable Pages preview alias as an authorized JavaScript origin.
2. Set a strong one-time Worker Secret `STAGING_BOOTSTRAP_TOKEN`, create the first owner through `POST /api/auth/bootstrap`, then remove the secret.
3. Complete authenticated browser E2E for login, workspace selection, staff invitation, POS bootstrap, CRUD, order/kitchen, settlement, offline reload/replay and logout. Also benchmark PBKDF2 login CPU time under the Workers Free 10 ms limit.
4. Choose/configure an email delivery provider before enabling password recovery or public registration.

No production merge or deployment has occurred.
