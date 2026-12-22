# BUGICHUGI POS — Launch Readiness Checklist

**Audit date:** 2026-12-22  
**Target:** Launch readiness today; production launch window 2026-12-23 or 2026-12-24.  
**Temporary launch URL selected:** `https://bugichugi-pos.vercel.app`  
**Final custom domain:** Deferred; founder will decide after initial launch.  
**Rule:** No production deployment, production migration, production Worker change or live customer traffic before explicit founder authorization.

## Verified complete

- [x] Main commit `d0464323426deb99027fde450c1d1ff4aafb7b9d` has successful post-merge GitHub Actions runs: POS Quality Checks #264 and Bugichugi POS CI #536.
- [x] Google sign-in succeeded in staging in a founder-confirmed manual smoke test.
- [x] Read-only AI Assistant returned a response in staging in a founder-confirmed manual smoke test.
- [x] Staging D1 has migration `0017_ai_assistant_usage.sql`.
- [x] Production D1 currently has migrations `0001` through `0016`; migration `0017` is not applied.
- [x] Production D1 query shows no migration 0017 yet. No production schema change was made in this audit.
- [x] Production Pages deployment is disabled in the Cloudflare project configuration.
- [x] Production Pages environment configuration now has an empty `VITE_CLOUDFLARE_API_URL`, so a future build can use the same-origin API route/service binding. This is configuration preparation only; no production build has consumed it yet.
- [x] Production Pages service binding points to `bugichugi-pos-production-api`.
- [x] Production Worker has a D1 binding to `bugichugi-pos-production`, Google Client ID and the production Pages origin allowlist.
- [x] Launch marketing documentation has been updated in PR #39 to avoid claiming roadmap verticals, automated payment verification or production AI availability as live.
- [x] Support SOP has been updated in PR #39 to identify response targets as internal targets, not a public SLA.

## Latest post-merge validation (2026-12-22)

- [x] PR #39 merged into `main` as `d0464323426deb99027fde450c1d1ff4aafb7b9d`.
- [x] Post-merge GitHub Actions workflows completed successfully: POS Quality Checks #264 and Bugichugi POS CI #536.
- [x] Fresh Cloudflare Pages preview deployed successfully from `qa-launch-validation` (based on the merged main commit); preview URL: `https://6a4742bf.bugichugi-pos-preview.pages.dev`.
- [x] Vercel preview for the QA branch is `READY`; it is a preview deployment, not the selected public production URL.
- [x] Cloudflare Pages production deployments remain disabled.

## Latest post-merge validation (2026-12-22)

- [x] PR #39 documentation update merged as `d0464323426deb99027fde450c1d1ff4aafb7b9d`; PR #40 AI production feature gate merged as `922a3117c9b77791f4f2bc6a26bc8e3ade29c0e3`.
- [x] PR #39 main workflows passed: POS Quality Checks #264 and Bugichugi POS CI #536.
- [x] PR #40 workflows passed: POS Quality Checks #272 and Bugichugi POS CI #540.
- [x] Cloudflare isolated QA Pages preview built and deployed from the AI-gate branch; Vercel PR preview was READY.
- [x] Cloudflare production deployments remain disabled.

## Isolated QA environment provisioned (2026-12-22)

- [x] Dedicated non-production D1 database `bugichugi-pos-qa-20261222` created in APAC, separate from existing staging and production databases.
- [x] Migrations `0001` through `0017` applied from the repository.
- [x] Verified QA database has zero users, businesses, memberships, orders, payment-ledger rows and AI usage rows after migration.
- [x] Dedicated QA API Worker `bugichugi-pos-qa-api` deployed and bound only to the QA D1 database; AI binding configured.
- [x] Dedicated Cloudflare Pages project `bugichugi-pos-qa-preview` created; preview service binding points to QA Worker. Production deployments disabled and no QA service binding configured for its production environment.
- [ ] Authenticated UI and business E2E still require a synthetic QA owner account and browser-driven acceptance. Public registration remains disabled; existing staging data has not been touched.
- [ ] D1 `PRAGMA integrity_check` remains unverified because Cloudflare API returned `SQLITE_AUTH`.

## Must complete before production launch

- [ ] Configure and verify `bugichugi-pos.vercel.app` as the temporary public launch URL and verify Google OAuth authorized origins/redirect URIs for that exact host.
- [x] Fresh Cloudflare Pages non-production preview built and deployed successfully from QA branch `qa-launch-validation`, commit `a9a013c3f530d87641500e5bf741752cbf1d5247`, based on merged main commit `d0464323426deb99027fde450c1d1ff4aafb7b9d`: `https://6a4742bf.bugichugi-pos-preview.pages.dev`. Direct main-branch production deployment remains intentionally disabled.
- [ ] Complete owner, manager and cashier authentication/access checks in a safe QA workspace.
- [ ] Complete controlled E2E checks with synthetic data: catalog/menu setup, purchase/stock receipt, sale/order, invoice, cash/manual payment record, refund/void, stock ledger, daily closing and reconciliation.
- [ ] Test tenant isolation and role permissions using separate test accounts/workspaces.
- [ ] Test duplicate/retry/idempotency behavior and offline recovery without touching the existing staging workspace's business data.
- [ ] Confirm a staffed support inbox owner, coverage hours and escalation route before publishing support response promises.
- [ ] Review production backup/export and rollback procedure; a Time Travel bookmark alone is not a full exported backup.
- [ ] Verify production Worker runtime logs/observability and alert/incident ownership.
- [x] AI Assistant is explicitly enabled only in preview/QA and disabled in Cloudflare production Pages configuration. Production Worker AI binding and migration 0017 remain unconfigured; production AI is not included until separately approved and acceptance-tested.
- [ ] Confirm final pricing and trial policy against the production application. Do not change current plan pricing without founder approval.
- [ ] Confirm payment methods are clearly described as manual records until merchant API/webhook integrations are completed.

## Current production blockers / cautions

1. **Production AI is not ready:** the production Worker has no Workers AI binding and production D1 is missing migration 0017. The app now fails closed and hides the AI Assistant unless the environment flag is explicitly true.
2. **No live production E2E acceptance:** passing CI and staging smoke tests do not prove the production business workflow.
3. **Preview freshness:** a new non-production Cloudflare Pages preview was successfully built from `qa-launch-validation`, whose parent is the merged main commit. Direct main deployment remains skipped by the production deployment guard.
4. **Database integrity:** a D1 `PRAGMA integrity_check` was not verified because the Cloudflare API returned an authorization error. Do not represent it as passed.
5. **Payment gateway:** automated bKash/Nagad/card verification is not active. Current payment entries are manual records.
6. **Commercial scope:** Restaurant POS is the current commercial product. Other verticals marked Coming Soon must not be marketed as live.
7. **Support SLA:** documented response times are internal targets, not public commitments, until staffing and monitoring are confirmed.
8. **Domain transition:** the initial launch uses `bugichugi-pos.vercel.app`; any future custom domain change must include DNS, TLS, Google OAuth, CORS/allowed-origin and production Pages/Worker configuration checks before switching.

## Launch-day gate

Production launch requires explicit founder authorization after the above items are reviewed. Before any production action, record the exact approved commit, production Worker version, migration list, backup/restore checkpoint, target domain and rollback owner. Keep the production deployment gate disabled until that approval is received.
