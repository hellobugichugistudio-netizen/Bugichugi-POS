# BUGICHUGI POS — Overall Completion Roadmap

Last updated: 2026-12-22

## Backend decision — 2026-12-22
- Founder selected Cloudflare Workers + D1 as the only approved POS backend; Firebase is not an application runtime or deployment target.
- PR #43 enforces Cloudflare AuthContext/AuthPages selection for all build environments and removes the Firebase compatibility build from CI.
- Production remains disabled while QA authentication and authenticated business E2E are completed.
- The isolated QA Pages preview build now runs lint, Node tests, Vitest, Worker integration tests and the production Vite build before publishing a preview.  
Working branch: `migration/cloudflare-only-backend`  
Pull request: #34 — https://github.com/hellobugichugistudio-netizen/Bugichugi-POS/pull/34

## Delivery guardrails

- All implementation and validation work stays on `migration/cloudflare-clean-staging`.
- Cloudflare Workers + D1 is the only approved application backend. Do not use Firebase for application runtime, auth, data, functions or deployments.
- Do not deploy production, change production Cloudflare resources, enable paid billing, or trigger a Vercel deployment without separate release-window approval.
- Legacy Firebase source and old Firebase data are not part of the active product. Keep the source archive isolated only until Cloudflare QA acceptance is complete; then remove Firebase packages, configs and legacy modules in a dedicated cleanup PR.
- A feature is not considered complete because its UI exists. Completion requires backend authorization, tenant isolation, idempotency, tests, staging deployment where approved, and authenticated browser acceptance.
- Planned business-template capabilities must remain visibly planned and must not be enabled by dashboard/navigation code.

## Current implementation update

### Individual dashboards — implementation started

- Owner retains the existing detailed owner dashboard; Admin, Manager, Cashier and Kitchen Staff use role-specific dashboard layouts.
- Owner and operational dashboards share a Business Template Status card showing only capabilities marked available; planned capabilities remain explicitly unavailable.
- Admin navigation entries were added to the existing operational navigation groups.
- Direct URL access now has a workspace role guard for dashboard, sales, tables, kitchen, catalog, inventory, purchasing, CRM, staff, finance, sync and profile routes.
- Route-guard tests cover ADMIN access and cashier/kitchen denial on finance routes. Dashboard component tests now cover Owner, Admin, Manager, Cashier and Kitchen Staff layouts, admin-only shortcuts, and the template status card.
- The role dashboards use the existing workspace snapshot only; they do not invent or fabricate live data.
- Direct route authorization is covered by route-guard tests. Dashboard UI tests are component-level only; authenticated browser journeys and live staging acceptance remain pending.
- Remaining: role-by-role authenticated browser acceptance, deeper template-specific operational widgets, and mobile/accessibility review.

## Workstream status

| Workstream | Current state | Remaining acceptance work |
|---|---|---|
| Authentication & workspace | PARTIAL | Configure staging Google OAuth and one-time owner bootstrap; authenticated login, workspace switching, invite and logout E2E; recovery email provider; measure Workers Free CPU budget. |
| Role permissions & navigation | HARDENED FOUNDATION / ACCEPTANCE PENDING | Direct URL guards cover workspace pages; Worker generic record reads now restrict finance, staff, purchasing and bank statement data to owner/admin/manager, while cashier can read customers and user preferences remain self-scoped. Automated cashier/kitchen negative-read tests added. Still verify every dedicated API route and authenticated browser role journeys. |
| Individual dashboards | IN PROGRESS | Test Owner/Admin/Manager/Cashier/Kitchen dashboards; template-specific widgets; correct date windows; empty/loading/error states; mobile responsiveness. |
| Business templates & capabilities | PARTIAL | Verify each template's enabled/planned capabilities; hide unavailable navigation; add per-template acceptance suites; preserve legacy enabledModules and restaurant adapter. |
| Universal catalog & inventory | IMPLEMENTED FOUNDATION | Full Retail/Grocery workflow acceptance; service items must not deduct stock; variants, serial/IMEI, batch/expiry and multi-warehouse remain gated until implemented. |
| Supplier purchasing | IMPLEMENTED FOUNDATION | Verify multi-item PO lifecycle, partial receipts, supplier credits/returns, payment allocation, outstanding balance and duplicate retry in authenticated staging. |
| Sales & order lifecycle | PARTIAL | Validate edit/hold/cancel/void/refund, delivery, credit sales and order-history parity; ensure one-time stock deduction and correct financial reversal. |
| Payments & settlement | PARTIAL | Authenticated cash/mobile/bank/card settlement E2E, partial/full/duplicate retry, cashier settlement and account reconciliation. |
| Expenses, cashbook & accounts | IMPLEMENTED FOUNDATION | Verify expense and supplier payment cash-ledger atomicity; verify cash/bank/mobile account opening balances, transfers, daily close, variance and duplicate close. Do not call this a full double-entry general ledger. |
| Customer refunds & returns | CODE IMPLEMENTED / STAGING VERIFY PENDING | Apply migration 0015 only after checking actual staging migration history; deploy staging Worker only after CI and explicit staging release decision; verify partial/full refund, returned stock, cash-ledger reversal and audit. |
| Refund history & return register | CODE IMPLEMENTED | Authenticated list/filter/amount totals and return quantities; test refresh after refund, account filtering and permissions. |
| Bank statement import & matching | SERVER-SIDE MATCH HARDENED / CSV IMPORT HARDENED / STAGING VERIFY PENDING | Dedicated manager-only match endpoint validates same-tenant statement/ledger, active bank or wallet account, exact amount/direction, date tolerance and optimistic version; audit event; unique partial index prevents ledger entry reuse; generic record updates blocked for match state; imported rows must be created unmatched and matched rows cannot be deleted. CSV partial-import recovery reloads persisted rows for safe retry. Remaining: partial/split allocations; reconciliation period locks; dedicated audit review UI. Unmatched resolution and reasoned review are implemented in the API/UI. Current UI provides possible bank-charge hints only (no automatic ledger posting) and filtered CSV export. |
| Finance reports | PARTIAL | Reconcile sales collection, supplier payments, refunds, expenses, daily closing and bank statement against cash ledger; test date filters, account balances and export arithmetic. |
| Offline-first & sync | PARTIAL | Browser reload/offline/reconnect/replay/conflict E2E; duplicate replay prevention; stale catalog and settlement recovery; failed queue retry and observability. |
| Frontend migration | PARTIAL | Cloudflare-only build selection is being enforced for all targets. Authenticated journey parity, responsive QA, accessibility and error-boundary acceptance remain; remove archived Firebase source/dependencies after QA acceptance. |
| Cloudflare staging & Pages preview | PARTIAL | Confirm current Worker version and D1 migrations from live staging; deploy latest approved staging Worker/migrations only after checks; authenticated browser acceptance. |
| Public product website & legal | PARTIAL | Verify product claims against actually available capabilities, pricing/plan gates, support/legal content and walkthrough accuracy. |
| Security, audit & reliability | PARTIAL | Full tenant-isolation and role-negative suite, idempotency races, audit completeness, input limits, backup/restore drill, load/CPU/subrequest checks. |



### Bank statement CSV hardening — 2026-12-21
- Extracted CSV parsing into `src/utils/bankStatementCsv.ts` so parsing can be tested independently of the React page.
- Added BOM removal; delimiter detection for comma, semicolon and tab; quoted fields and escaped quotes; CRLF handling; unclosed-quote and inconsistent-column rejection.
- Enforced a strict 500-row ceiling in the parser itself (not only in the upload handler).
- Validates real calendar dates for supported ISO/year-first and day-first formats; impossible dates are rejected rather than normalized.
- Validates positive debit/credit values, rejects rows containing both debit and credit, requires both debit and credit headers when either is used, and rejects conflicting Amount vs Debit/Credit values.
- Finance reconciliation UI now shows a separate Reviewed count and exposes review reason, reviewer ID and review timestamp for resolved statement rows.
- New focused tests: `npx tsx --test tests/bank_statement_csv.test.ts` — 7/7 passed.
- Local validation on this commit: `npm run lint` passed; `npm run build` passed; `npm run test:worker` passed (38/38); `npm test` passed (54 passed, 1 skipped). The skipped check is the live Firestore Rules Emulator integration, which requires the emulator/Java environment.
- These are local branch checks only. No Worker deployment, Pages deployment, Vercel deployment, D1 migration, authenticated browser acceptance or production change was performed.



### Role dashboards and template readiness test coverage — 2026-12-21
- Added component-level rendering tests for Owner, Admin, Manager, Cashier and Kitchen Staff dashboards.
- Verified Admin-only team and finance shortcuts are not exposed on Manager or Cashier dashboards; Cashier receives POS/customer shortcuts; Kitchen Staff receives the kitchen queue without financial metrics or purchasing shortcuts.
- Verified Owner remains on the full Owner Dashboard.
- Verified the Business Template Status card labels planned capabilities as Planned, available capabilities as Available, and handles legacy workspaces with no configured template.
- Added a matrix assertion across all 10 business templates: no capability whose registry readiness is `planned` can appear in `enabledCapabilities`.
- Verification: `npx vitest run tests/role_dashboard.test.tsx` — 7/7 passed; `npx tsx --test tests/business_templates.test.ts` — 8/8 passed; full `npm run test:vitest` — 41/41 passed; `npm test` — 62 passed, 1 skipped; `npm run test:worker` — 38/38 passed; `npm run lint` and `npm run build` passed.
- The skipped Firestore Rules Emulator integration still requires a running emulator/Java environment. Component tests do not replace authenticated browser acceptance.
- No code changes were made to dashboard permissions or operational behavior; this batch adds regression coverage and corrects roadmap status only. No deployment, D1 migration or production change was performed.

## Release gates

### Gate A — feature implementation
- Dashboard and reconciliation changes compile and pass all relevant tests.
- No planned capability is exposed as available.
- No role can view or mutate records outside its permission and tenant.

### Gate B — staging backend
- Confirm migration history and current Worker deployment from live staging.
- Apply only missing staging migrations after reviewing SQL and backups/rollback implications.
- Deploy only to the named staging Worker and run post-deploy health/API smoke checks.
- Do not run a production deployment.

### Gate C — authenticated acceptance
- Configure staging-only Google OAuth and owner bootstrap.
- Exercise Owner, Admin, Manager, Cashier and Kitchen Staff journeys.
- Exercise at least Retail and Grocery end-to-end before calling those workflows ready.
- Validate Finance end-to-end: sale → collection → cash/bank ledger → expense/purchase/refund → statement match → daily close/report.
- Validate offline reload and replay.

### Gate D — release review
- Review PR #34 conflicts and changed files.
- Confirm all CI checks and staging acceptance evidence.
- Only after explicit user approval, consider merge/deployment. Vercel remains deferred until explicitly requested.

## Next implementation sequence

1. Complete bank reconciliation: partial/split allocations, reconciliation period locks and dedicated audit review UI.
2. Add end-to-end Finance reconciliation tests across sales, suppliers, expenses, refunds, cash accounts and daily closing.
3. Complete Retail + Grocery operational acceptance and fix workflow gaps.
4. Run authenticated role/security/tenant/offline regression, including mobile and accessibility review.
5. Reconcile live staging migration/Worker state, then request approval before any staging deployment requiring data or service changes.


## 2026-12-21 — Cloudflare staging release and production isolation
- Applied and verified staging D1 migrations `0012`–`0016`; exported D1 SQL before schema changes.
- Deployed Worker version `31` (source commit `f34a6cce`) to the staging Worker at 100%; post-deploy auth, registration, D1 health, Pages proxy and CORS smoke checks passed.
- Production Cloudflare Worker/D1 resources are not provisioned. Vercel remains on the Firebase backend until a separate production cutover is approved and accepted.
- PR #34 must be merged only after its `main` conflicts are resolved and the Vercel deployment is explicitly skipped; Cloudflare preview success is not production acceptance.
