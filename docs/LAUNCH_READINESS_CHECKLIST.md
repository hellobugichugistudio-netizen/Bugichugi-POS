# BUGICHUGI POS — Launch Readiness Checklist

**Audit date:** 2026-12-22  
**Target launch window:** 2026-12-23 or 2026-12-24; no production launch today.  
**Cloudflare launch URL candidate:** `https://bugichugi-pos-preview.pages.dev` (not yet released; production deployment remains disabled).  
**Final custom domain:** Deferred until after initial launch.  
**Backend decision:** Cloudflare Workers + D1 only. Firebase is retired as an application backend.  
**Safety rule:** No production deployment, production migration, production Worker change, or live customer traffic today (2026-12-22).

## Verified complete

- [x] PR #39 launch documentation merged as `d0464323426deb99027fde450c1d1ff4aafb7b9d`.
- [x] PR #40 AI Assistant fail-closed production feature gate merged as `922a3117c9b77791f4f2bc6a26bc8e3ade29c0e3`.
- [x] PR #41 public landing/legal copy corrections merged as `36db4ff59e093235fca96cc619d16277e9b513ec`.
- [x] PR #43 Cloudflare-only build backend merged as `8b23f95fdeea0d5dc4e37b8d2e6f7f1ff1eff6c9`.
- [x] Main CI #556 and POS Quality Checks #289 passed; Cloudflare runtime import scan, typecheck, ESLint, Node tests, Worker tests, Vitest and Vite build passed.
- [x] PR #39 checks passed: POS Quality Checks #264 and Bugichugi POS CI #536.
- [x] PR #40 checks passed: POS Quality Checks #272 and Bugichugi POS CI #540.
- [x] PR #41 checks passed on its branch: POS Quality Checks #279 and Bugichugi POS CI #543.
- [x] A dedicated non-production D1 database `bugichugi-pos-qa-20261222` was created in APAC, separate from existing staging and production.
- [x] QA database migrations `0001` through `0017` were applied from the repository.
- [x] QA database query verified zero users, businesses, memberships, orders, payment-ledger rows and AI usage rows; 19 application tables are present.
- [x] Dedicated QA Worker `bugichugi-pos-qa-api` deployed with its own D1 binding and Workers AI binding.
- [x] Dedicated Cloudflare Pages project `bugichugi-pos-qa-preview` created with its preview service binding connected to the QA Worker. Production deployments are disabled and the production environment has no QA service binding.
- [x] QA preview branch deployment `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev` built and deployed successfully; the QA Pages build now runs lint, Node tests, Vitest, Worker integration tests and Vite build before publishing.
- [x] Live read-only QA checks: landing, Privacy, Terms and Data Protection pages returned HTTP 200; same-origin `/api/health` returned HTTP 200 with D1 connected.
- [x] QA preview browser CORS test to the dedicated QA Worker returned HTTP 200 from the earlier QA origin; the current stable branch alias is now included in the QA Worker's `ALLOWED_ORIGINS`.
- [x] QA registration remains disabled. No synthetic users or businesses were created; the one-time bootstrap secret has not been configured.
- [x] AI Assistant is fail-closed in code: hidden and route-redirected unless `VITE_AI_ASSISTANT_ENABLED=true`.
- [x] Cloudflare staging/QA preview flag is `true`; Cloudflare production Pages flag is `false`.
- [x] PR #41 removes stale Firestore-specific public copy, narrows offline capability claims, and clarifies that AI is not live in public production.
- [x] Cloudflare Pages production deployments remain disabled.

## Production configuration facts

- Production Cloudflare Pages is configured for the Cloudflare backend, same-origin API routing and the production Worker service binding. This is preparation only; no new production build has consumed the configuration.
- Production Worker `bugichugi-pos-production-api` is bound to production D1, has public registration disabled, and currently allows only `https://bugichugi-pos-preview.pages.dev` as a browser origin. No Vercel launch URL is in scope.
- Production D1 has migrations `0001`–`0016`; migration `0017_ai_assistant_usage.sql` is not applied.
- Production Worker has no Workers AI binding. AI Assistant remains disabled in production Pages configuration.
- Production D1 business tables were previously verified empty for users, businesses, memberships, orders and payment records. No production schema/data writes were performed in this audit.
- A production D1 export job was generated, but the resulting SQL file was not downloaded and archived; do not count this as a verified durable backup. A Time Travel bookmark is also not a full export.

## Must complete before production launch

- [x] Complete the Cloudflare-only build PR and verify CI; every Vite build target selects Cloudflare AuthContext/AuthPages and the Firebase compatibility build was removed from CI.
- [ ] Validate the Cloudflare Pages release candidate using the QA preview, then promote only after authenticated E2E and backup/restore acceptance.
- [ ] Confirm the temporary Cloudflare launch URL and production Pages deployment settings before release; keep production deployments disabled until the approved release window.
- [ ] Add `https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev` to the staging Google OAuth Web client's Authorized JavaScript origins. The QA Worker CORS allowlist already includes this stable alias; browser sign-in remains blocked until the OAuth Console origin is saved.
- [ ] Configure the QA Worker's one-time `STAGING_BOOTSTRAP_TOKEN` secret through Cloudflare's secret manager, create a QA owner, and invite separate manager/cashier test users. Do not enable public registration.
- [ ] Complete authenticated owner, manager and cashier access checks in the isolated QA workspace.
- [ ] Complete controlled E2E tests with synthetic data: catalog/menu setup, purchase/stock receipt, sale/order, invoice, manual payment record, refund/void, stock ledger, daily close and reconciliation.
- [ ] Test tenant isolation, role permissions, duplicate/retry/idempotency and offline recovery in QA.
- [ ] Verify production D1 backup download/archive and perform a restore rehearsal into a disposable database. `PRAGMA integrity_check` remains unverified because the Cloudflare API returned `SQLITE_AUTH`.
- [ ] Verify production Worker runtime logs, monitoring, alert ownership and incident escalation.
- [ ] Confirm staffed support inbox owner, coverage hours and escalation route; internal response targets are not a public SLA.
- [ ] Confirm final pricing and trial policy against the production application. Do not change plan pricing without founder approval.
- [ ] Keep bKash/Nagad/Card/Bank Transfer clearly labeled as manual records; automated merchant verification/webhooks are not active.
- [ ] Record final release commit, production Worker version, migration list, verified backup/restore checkpoint, target URL and rollback owner before any production launch.

## Current launch blockers / cautions

1. **Cloudflare-only build migration:** merged and CI passed. Firebase source files remain only as an inactive migration/test archive; no build target selects them.
2. **Google OAuth:** isolated QA origin currently returns `origin_mismatch`; exact JavaScript origin must be authorized in the Google OAuth Web Client.
3. **No authenticated QA E2E yet:** the QA backend is isolated and healthy, but registration is disabled and the one-time bootstrap secret is not configured.
4. **Production AI is not ready:** production Worker lacks AI binding and production D1 lacks migration 0017. The app now hides AI in production unless explicitly enabled.
5. **No production cutover:** Cloudflare Pages production deployment is disabled. No live traffic has been moved.
6. **Backup not fully verified:** a D1 export job was generated but not archived; Time Travel bookmark alone is insufficient.
7. **Database integrity:** D1 `PRAGMA integrity_check` was not verified because Cloudflare returned `SQLITE_AUTH`.
8. **Payments:** automated bKash/Nagad/card merchant verification is not active; payment entries are manual records.
9. **Commercial scope:** Restaurant POS is the current commercial product. Other verticals marked Coming Soon must not be marketed as live.
10. **Support SLA:** documented response times are internal targets, not public commitments, until staffing and monitoring are confirmed.

## Launch-day gate

Production launch requires a separate release-window approval after all critical blockers are reviewed. Production must remain disabled until the founder approves the exact release commit, Cloudflare target URL, production Worker/D1 changes, backup/restore checkpoint, and rollback owner.
