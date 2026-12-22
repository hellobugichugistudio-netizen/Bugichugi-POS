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

## Latest post-merge validation (2026-12-22)\n\n- [x] PR #39 merged into `main` as `d0464323426deb99027fde450c1d1ff4aafb7b9d`.\n- [x] Post-merge GitHub Actions workflows completed successfully: POS Quality Checks #264 and Bugichugi POS CI #536.\n- [x] Fresh Cloudflare Pages preview deployed successfully from `qa-launch-validation` (based on the merged main commit); preview URL: `https://6a4742bf.bugichugi-pos-preview.pages.dev`.\n- [x] Vercel preview for the QA branch is `READY`; it is a preview deployment, not the selected public production URL.\n- [x] Cloudflare Pages production deployments remain disabled.\n\n## Must complete before production launch

- [ ] Configure and verify `bugichugi-pos.vercel.app` as the temporary public launch URL and verify Google OAuth authorized origins/redirect URIs for that exact host.
- [x] Fresh Cloudflare Pages non-production preview built and deployed successfully from QA branch `qa-launch-validation`, commit `a9a013c3f530d87641500e5bf741752cbf1d5247`, based on merged main commit `d0464323426deb99027fde450c1d1ff4aafb7b9d`: `https://6a4742bf.bugichugi-pos-preview.pages.dev`. Direct main-branch production deployment remains intentionally disabled.
- [ ] Complete owner, manager and cashier authentication/access checks in a safe QA workspace.
- [ ] Complete controlled E2E checks with synthetic data: catalog/menu setup, purchase/stock receipt, sale/order, invoice, cash/manual payment record, refund/void, stock ledger, daily closing and reconciliation.
- [ ] Test tenant isolation and role permissions using separate test accounts/workspaces.
- [ ] Test duplicate/retry/idempotency behavior and offline recovery without touching the existing staging workspace's business data.
- [ ] Confirm a staffed support inbox owner, coverage hours and escalation route before publishing support response promises.
- [ ] Review production backup/export and rollback procedure; a Time Travel bookmark alone is not a full exported backup.
- [ ] Verify production Worker runtime logs/observability and alert/incident ownership.
- [ ] Decide whether AI Assistant is included in launch. If yes, first prepare and review production migration 0017 and AI binding, then apply only after explicit approval and run production acceptance tests. If not, keep AI unavailable/hidden in production until a later release.
- [ ] Confirm final pricing and trial policy against the production application. Do not change current plan pricing without founder approval.
- [ ] Confirm payment methods are clearly described as manual records until merchant API/webhook integrations are completed.

## Current production blockers / cautions

1. **Production AI is not ready:** the production Worker settings currently show no Workers AI binding, and production D1 is missing migration 0017.
2. **No live production E2E acceptance:** passing CI and staging smoke tests do not prove the production business workflow.
3. **Preview freshness:** a new non-production Cloudflare Pages preview was successfully built from `qa-launch-validation`, whose parent is the merged main commit. Direct main deployment remains skipped by the production deployment guard.
4. **Database integrity:** a D1 `PRAGMA integrity_check` was not verified because the Cloudflare API returned an authorization error. Do not represent it as passed.
5. **Payment gateway:** automated bKash/Nagad/card verification is not active. Current payment entries are manual records.
6. **Commercial scope:** Restaurant POS is the current commercial product. Other verticals marked Coming Soon must not be marketed as live.
7. **Support SLA:** documented response times are internal targets, not public commitments, until staffing and monitoring are confirmed.
8. **Domain transition:** the initial launch uses `bugichugi-pos.vercel.app`; any future custom domain change must include DNS, TLS, Google OAuth, CORS/allowed-origin and production Pages/Worker configuration checks before switching.

## Launch-day gate

Production launch requires explicit founder authorization after the above items are reviewed. Before any production action, record the exact approved commit, production Worker version, migration list, backup/restore checkpoint, target domain and rollback owner. Keep the production deployment gate disabled until that approval is received.
