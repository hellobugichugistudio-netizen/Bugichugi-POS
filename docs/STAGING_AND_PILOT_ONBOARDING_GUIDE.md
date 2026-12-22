# BUGICHUGI POS — Isolated QA, Staging & Pilot Onboarding Guide

**Audit date:** 2026-12-22  
**Commercial scope:** Restaurant POS only. Other verticals are roadmap/Coming Soon.  
**Production safety:** Do not use production accounts, production data or real customer/payment records during QA.

## 1. Environment inventory

| Environment | Frontend | API | Database | Notes |
|---|---|---|---|---|
| Existing staging | `bugichugi-pos-preview` Pages project | `bugichugi-pos-clean-staging-api` | `bugichugi-pos-clean-staging` | Contains existing staging data. Do not repurpose as disposable QA. |
| Isolated QA | `bugichugi-pos-qa-preview` Pages project | `bugichugi-pos-qa-api` | `bugichugi-pos-qa-20261222` | Dedicated, empty QA environment; migrations 0001–0017 applied. |
| Production | Cloudflare production Pages configuration (deployments disabled) / Vercel alias currently on older Firebase build | `bugichugi-pos-production-api` | `bugichugi-pos-production` | No production launch or backend cutover has been approved. |

QA preview URL at audit time:
`https://bb70a5e7.bugichugi-pos-qa-preview.pages.dev`

QA verification performed:
- Landing, Privacy, Terms and Data Protection pages returned HTTP 200.
- Same-origin `/api/health` returned HTTP 200 with D1 connected.
- Browser cross-origin GET to the QA Worker returned HTTP 200 and passed CORS.
- QA database has zero users, businesses, memberships, orders, payment records and AI usage rows.
- Public registration is disabled. The first owner must use the private one-time bootstrap flow.
- Google sign-in currently returns `Error 400: origin_mismatch` for the QA preview origin.

## 2. Required one-time QA setup

### A. Authorize Google OAuth origin

In the Google Cloud Console, open the Web OAuth client used by the Cloudflare Worker and add this exact Authorized JavaScript origin:

`https://bb70a5e7.bugichugi-pos-qa-preview.pages.dev`

Save, wait for the configuration to propagate, then re-test Google sign-in. Do not add a wildcard origin.

### B. Configure the one-time owner bootstrap

1. In Cloudflare Dashboard, open Worker `bugichugi-pos-qa-api`.
2. Under Settings → Variables & Secrets, add a **secret** named `STAGING_BOOTSTRAP_TOKEN`.
3. Generate a high-entropy one-time value and keep it private. Do not commit it or paste it into GitHub.
4. Open the QA preview's `/auth/bootstrap` page and use the token to create the first synthetic QA owner.
5. After the first owner is created, remove `STAGING_BOOTSTRAP_TOKEN` from the Worker secrets.
6. Keep `ALLOW_PUBLIC_REGISTRATION=false`. Do not open public registration to create test accounts.

The bootstrap endpoint only works while the QA D1 database has no users/businesses and the one-time secret is configured. Do not use this procedure on production.

## 3. QA account and workspace plan

After the first QA owner is created:
1. Create a synthetic restaurant workspace named clearly as QA/test data.
2. Invite one synthetic Manager and one synthetic Cashier account through the normal workspace invitation flow.
3. Use separate browser profiles/devices for Owner, Manager and Cashier.
4. Never import real customer names, phone numbers, payment references or staff data into QA.
5. Keep QA data isolated from the existing staging workspace.

## 4. Controlled QA test sequence

Run the following using synthetic data only:

1. **Authentication and workspace**
   - Owner sign-in and initial workspace access.
   - Manager and Cashier invitations and first sign-in.
   - Role permissions and unauthorized-route denial.
   - Tenant isolation between two separate synthetic workspaces, if available.

2. **Restaurant setup**
   - Business profile, menu categories, products, modifiers and tables.
   - Ingredient catalog, recipe setup, suppliers and opening stock.
   - Confirm BDT currency and Asia/Dhaka time zone.

3. **POS and financial workflows**
   - Dine-in and takeaway order creation.
   - Invoice/receipt rendering and supported printer test.
   - Cash and manual bKash/Nagad/Card/Bank Transfer records.
   - Refund/void permissions, ledger reversal behavior and audit trail.
   - Daily close and reconciliation.

4. **Inventory and offline**
   - Purchase/stock receipt and stock ledger.
   - Offline queue creation, reload persistence, reconnect and sync.
   - Duplicate/retry/idempotency behavior.
   - Failed queue recovery and sync status.
   - Do not clear browser storage while pending queue items remain.

5. **AI Assistant**
   - AI Assistant is enabled only in QA/preview when `VITE_AI_ASSISTANT_ENABLED=true`.
   - Confirm read-only answers, workspace scoping, role gating and daily usage limit.
   - Do not treat QA AI success as production AI acceptance.

## 5. Pilot onboarding gates

Before inviting a real pilot outlet:
- Complete all synthetic QA steps and record evidence.
- Confirm device, browser, network and printer compatibility with the outlet's exact setup.
- Agree pilot scope and data-handling terms in writing.
- Confirm support owner, coverage hours and escalation path.
- Make clear that payment methods are manual records; automated merchant verification is not active.
- Keep unapproved prices, trials, integrations, SLA and unreleased verticals out of the offer.

## 6. Production handoff

The production handoff is a separate, explicitly approved process. Follow:
- `docs/PRODUCTION_DEPLOYMENT_AND_ROLLBACK_PLAN.md`
- `docs/BACKUP_RECOVERY_AND_MONITORING_SOP.md`
- `docs/LAUNCH_READINESS_CHECKLIST.md`

Do not promote QA data to production. Do not enable production deployments, apply production migrations, change production Worker bindings/origins or switch customer traffic without explicit founder approval.
