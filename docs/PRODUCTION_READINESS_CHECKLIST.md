# BUGICHUGI POS — Commercial Production Readiness Checklist

**Audit date:** 2026-12-22  
**Commercial scope:** Restaurant POS only. Other business verticals remain roadmap/Coming Soon.  
**Release status:** Not approved for production launch. See `docs/LAUNCH_READINESS_CHECKLIST.md`.

## 1. Security, authentication and tenant isolation

- [x] Cloudflare Worker API enforces authenticated sessions and workspace-scoped access in the current Cloudflare backend.
- [x] Owner, Manager and Cashier roles are represented in the application and backend authorization flow.
- [x] Public registration is disabled in the isolated QA Worker and production Worker.
- [x] QA uses a separate D1 database and Worker; existing staging and production databases are not used for QA data.
- [x] AI Assistant route and navigation fail closed unless `VITE_AI_ASSISTANT_ENABLED=true`.
- [ ] **External blocker:** Add `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev` to the staging Google OAuth Web client's Authorized JavaScript origins. The QA Worker CORS allowlist already includes this origin.
- [ ] **External blocker:** Configure the QA Worker's one-time bootstrap secret and create a synthetic QA owner; then invite separate manager/cashier users.
- [x] **Migration gate:** PR #43 merged; every build target selects Cloudflare and CI passed. QA authenticated E2E must still pass before any production release.
- [ ] Complete authenticated Owner, Manager and Cashier browser acceptance in the isolated QA workspace.
- [ ] Complete cross-tenant isolation and role-negative tests with separate synthetic workspaces/accounts.

## 2. Financial, POS and offline workflow

- [x] POS uses BDT minor-unit integer calculations in the application logic.
- [x] Order idempotency/retry protections and stock/ledger persistence tests are part of CI.
- [x] QA Worker health and same-origin API proxy health returned HTTP 200 with D1 connected.
- [ ] Complete synthetic-data E2E: menu/catalog, purchase/stock receipt, order/sale, invoice, cash/manual tender, refund/void, stock ledger, daily close and reconciliation.
- [ ] Test offline queue, duplicate retry, reconnect and failed-item recovery on supported target devices.
- [ ] Test actual printer/device combinations before promising compatibility.
- [ ] Confirm daily-close and refund/void flows against the current deployed backend, not only unit tests.

## 3. Infrastructure, CI/CD and backups

- [x] Main CI and POS Quality Checks passed on the latest Cloudflare-only main commit `8b23f95fdeea0d5dc4e37b8d2e6f7f1ff1eff6c9` (CI #556 and Quality #289 passed).
- [x] Cloudflare Pages production deployment remains disabled.
- [x] Isolated QA D1 has migrations `0001`–`0017` and zero business/test data at audit time.
- [x] Production D1 remains on migrations `0001`–`0016`; no production migration was applied.
- [ ] Archive a full production D1 SQL export in approved private storage.
- [ ] Restore the export into a disposable D1 database and record successful verification.
- [ ] Verify D1 integrity using an approved method; `PRAGMA integrity_check` was not verified because the API returned `SQLITE_AUTH`.
- [ ] Configure and verify backup scheduling, retention, Worker monitoring and alert ownership.
- [ ] Confirm rollback procedure and named release owner.

## 4. AI, payments and commercial readiness

- [x] AI Assistant is enabled only in Cloudflare preview/QA and explicitly disabled in Cloudflare production Pages configuration.
- [x] Production Worker has no Workers AI binding; production D1 lacks migration `0017_ai_assistant_usage.sql`.
- [ ] Decide separately whether production AI is part of a later release. If yes, review migration 0017, AI binding, usage limits, cost monitoring and privacy acceptance before any production action.
- [x] Cash, bKash, Nagad, Card and Bank Transfer are documented as manual payment records.
- [ ] Automated bKash/Nagad/card merchant verification and webhooks remain out of scope until merchant credentials, integration and reconciliation acceptance are complete.
- [ ] Confirm actual plan names, prices, trials, limits and entitlements against the deployed product before publication.
- [ ] Do not change configured plan defaults or publish unapproved proposed prices without founder approval.

## 5. Legal, support and customer operations

- [x] Public landing/legal copy avoids stale Firestore-specific claims and does not claim AI is live in public production.
- [x] Go-to-market documentation distinguishes live Restaurant POS scope from roadmap verticals.
- [x] Support response targets are described as internal targets, not a public SLA.
- [ ] Confirm a staffed support inbox owner, coverage hours, incident escalation and customer communication owner.
- [ ] Confirm privacy/data retention, backup retention and customer data export/deletion procedures against the actual deployed backend.
- [ ] Complete a supervised pilot with approved outlets and synthetic-to-real data transition plan before broad commercial launch.

## Launch decision

Production readiness is **not passed**. Firebase is retired as an application backend; Cloudflare Workers + D1 is the sole approved target. Passing CI, successful preview deployment and a healthy isolated QA API do not replace authenticated business E2E acceptance or production sign-in verification.

Do not enable production deployment, apply production migrations, change production Worker bindings/origins or move customer traffic until the founder approves the exact release plan and all critical gates above are closed.
