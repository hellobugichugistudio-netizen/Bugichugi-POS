# BUGICHUGI POS — Universal Business Platform Upgrade Plan

Decision: upgrade existing BUGICHUGI POS; keep all core features free; deliver full browser-based offline operations with automatic cloud sync.
Repository: hellobugichugistudio-netizen/Bugichugi-POS
Base: main
Working branch: feature/universal-business-platform
Environment boundary: staging/preview only. Do not deploy to production or change production Firebase, Vercel, payment, or customer data.

## 1. Product principles
- No fixed business category. Tenants define their own category, business model, currency, tax settings, and modules.
- Product, service, and hybrid sales are first-class.
- All core features are free. Remove trial expiry and paid-plan feature gates only after safe migration and authorization review.
- Browser-only delivery; PWA installation is optional.
- Offline operations are guaranteed only after first sign-in, app-shell load, and initial data sync on that device.
- Cloud sync is eventual, observable, retryable, idempotent, and conflict-aware.
- Preserve restaurant workflows as an optional module; do not delete restaurant tables, kitchen flows, recipes, or payment settlement paths.
- Tenant isolation, RBAC, financial integrity, auditability, and backups are release blockers.

## 2. Audited repository baseline (2026-12-19)
- React 19, TypeScript, Vite 8, React Router 7.
- Firebase Authentication, Cloud Firestore, Firebase Functions v2.
- IndexedDB via idb; current database name bugichugi_pos_offline_v1.
- Existing offline catalog snapshot, local orders, sync queue, and restaurant order/payment replay in PosContext.
- Existing domain model is restaurant-centric: TenantBusiness, MenuCategory, MenuProduct, RestaurantTable, Ingredient, PurchaseOrder, CustomerProfile, ExpenseRecord, and restaurant order types.
- platformDefaults.ts currently defines paid Starter, Growth, Professional, and Enterprise plans.
- Existing CI runs TypeScript/ESLint, Node tests, Firestore emulator tests, Vitest, Vite build, and Functions build.
- Staging Firebase project: bugichugi-pos-staging; use the (default) Firestore database. A staging-only rules workflow requires manual confirmation and GitHub staging-environment WIF secrets.
- An older offline-sync branch has diverged from current main. Do not merge it wholesale; selectively port only verified changes.

## 3. Target generic domain model
- BusinessProfile: tenantId, displayName, categoryId/customCategoryName, businessModel (PRODUCT/SERVICE/HYBRID), currency, timezone, tax settings, receipt settings, enabled modules.
- BusinessCategory: tenant-owned category; no mandatory global category.
- CatalogCategory: generic grouping independent of industry.
- CatalogItem: PRODUCT or SERVICE, SKU/code, unit, price, optional cost, tax profile, stock-tracked flag, active/archive status, custom attributes.
- UnitOfMeasure: tenant-defined units and conversion metadata.
- Invoice and InvoiceLine: immutable line snapshots, quantity, discounts, tax, totals in integer minor units.
- Payment and PaymentAllocation: cash, manual MFS, card, bank, split payment, due balance; verification must never be inferred.
- Customer, Supplier, Expense, Income, Purchase, StockMovement, Account, CashSession.
- CustomFieldDefinition and CustomFieldValue with typed, validated values.
- AuditEvent and SyncOperation with stable client IDs, tenantId, actor, schema version, timestamps, and operation state.
- Add compatibility adapters mapping existing restaurant menu/products/orders to generic catalog/invoice concepts. Do not rewrite every restaurant screen in the first release.

## 4. Universal modules
P0: business onboarding/profile; custom category; product/service/hybrid setup; generic catalog/categories/units/custom fields; billing/invoice; discount/tax; split/manual payment; due tracking; printable receipt; customers; expenses/income; cashbook; basic financial reports; local-first persistence and sync diagnostics.
P1: inventory, purchases, suppliers, stock adjustments, returns, profit/loss, sales summaries, customer/supplier ledgers, staff roles, audit history, CSV/JSON export, tested backup/restore.
P2: multiple branches/devices, barcode workflows, industry templates, specialist modules.
Restaurant workflows remain optional and must pass regression tests.

## 5. Offline-first architecture
### Browser storage
- Introduce versioned IndexedDB schema migrations; do not destructively replace bugichugi_pos_offline_v1.
- Stores: tenant snapshots, business profiles, catalog, customers, invoices, invoice lines, payments, inventory, expenses, purchases, audit events, sync outbox, sync cursors, conflict records, device metadata.
- Every local record and query must be tenant-scoped.
- Use atomic IndexedDB transactions for invoice + lines + payments + stock movements + outbox enqueue.
- Store money as integer minor units (paisa/cents), never floating-point totals.
- Use stable UUID operation IDs and server-side idempotency receipts.
### PWA
- Add manifest, icons, HTTPS service-worker registration, versioned app-shell precache, offline fallback, and safe update lifecycle.
- Do not cache authenticated API responses or sensitive pages in Cache API. Business records belong in IndexedDB with explicit tenant-aware handling.
- Show connection state, last sync, pending/failed operations, stale catalog warnings, and local storage health.
### Sync protocol
- Outbox operation fields: operationId, tenantId, actorUid, entityType, entityId, operationType, schemaVersion, createdAt, payload, retry metadata.
- Server validates membership, role, tenant ownership, schema, and business invariants.
- Idempotency receipts prevent duplicate invoices, payments, stock movements, or balance changes.
- Use per-entity versions and explicit conflict policies. Financial records are append-only or reversal-based; never last-write-wins for payments, invoices, or stock ledger.
- Retry with exponential backoff and jitter; expose manual retry and useful error details.
- Background Sync is an enhancement only. Also sync on app focus, online event, route entry, and explicit user action because browser scheduling is not guaranteed.
- Multi-device offline writes reconcile deterministically. Do not promise live cross-device visibility while disconnected.
### Offline authentication limits
- First sign-in and initial business data download require connectivity.
- A previously authenticated device may unlock a locally cached workspace offline through a carefully designed local-session gate.
- New registrations, password resets, role changes, and server-authoritative payment verification require connectivity.
- Revalidate authorization on reconnection; suspend privileged actions if membership or role was revoked.

## 6. Free entitlement migration
- Replace paid-plan feature gates with one FREE entitlement profile for all core features.
- Remove trial countdown/expiry as a barrier to business operations.
- Keep rate limits, quotas, storage safeguards, and fair-use controls as infrastructure protections, not paid feature tiers.
- Back up and migrate existing tenant records idempotently.
- Never delete historical invoices, payments, ledgers, audit events, or user records.
- Review UI routes, server endpoints, Cloud Functions, and Firestore rules; frontend-only changes are insufficient.
- Do not market unlimited infrastructure or guaranteed uptime.

## 7. Security and financial controls
- Preserve default-deny Firestore rules and enforce tenant membership on every read/write.
- Verify role and tenant authorization server-side for privileged and financial operations.
- Prevent cross-tenant reads, writes, references, and local cache leakage on account switching.
- Validate custom field types, lengths, and payload sizes.
- Payment verification remains server-authoritative; offline MFS/card/bank entries remain manual/unverified until verified.
- Use immutable ledger records and reversal entries for refunds/voids.
- Keep PII/business data out of telemetry; redact tokens, emails, phone numbers, and customer data from diagnostics.
- Test storage eviction, quota exhaustion, corrupted cache, clock skew, tab concurrency, and interrupted sync.

## 8. Staged implementation
Stage 0 — Baseline and environment safety: confirm main SHA, CI, Vercel preview isolation, staging Firebase config, authorized domain, and staging rules; create a feature branch from current main; ensure production project ID cannot enter preview bundles; use synthetic test accounts/tenants only.
Stage 1 — Domain foundation: generic types, validators, repositories, schema versioning, generic Firestore collections/rules, restaurant adapters; test schema, migration, tenant isolation, restaurant regression.
Stage 2 — Universal onboarding/catalog: business profile/category/model; product/service/hybrid catalog, categories, units, custom fields; test no-category-required flow and CRUD.
Stage 3 — Universal billing/accounts: invoices, lines, payments, customer balances, expenses/income, cashbook/reports; integer minor-unit calculations; test tax, rounding, split/partial payments, duplicate submissions, refunds/reversals, due balances.
Stage 4 — Full offline engine: IndexedDB migration, atomic local writes, offline invoice/payment/expense/purchase/stock, durable outbox, retry/conflict UI, tenant-switch isolation, PWA shell; test offline create/reload/restart/reconnect/interrupted sync/duplicate replay/concurrent devices.
Stage 5 — Free entitlement conversion: migrate plan-gated behavior to FREE; preserve historical billing/audit records; test existing/new tenants, expired trials, roles, and no accidental privilege escalation.
Stage 6 — Staging pilot/release gate: preview only after confirming it uses bugichugi-pos-staging; emulator tests, browser E2E, mobile/tablet QA, storage/quota tests, financial reconciliation, security review, backup/restore drill. Production rollout requires separate explicit approval and rollback plan.

## 9. Acceptance criteria
- New user creates a business without a fixed industry selection.
- Business chooses product, service, or hybrid and defines custom categories/fields.
- User creates/prints invoices, records income/expenses, and views balances.
- After initial setup and sync, core sales/billing/accounting workflows work offline in the same browser profile.
- Refresh and browser restart do not lose committed local transactions.
- Reconnection syncs every operation exactly once in financial effect.
- Failed/interrupted operations remain visible and retry safely.
- Tenant switching never reveals another tenant's cached records.
- Restaurant workflows, payment settlement, and reports pass regression tests.
- Core features work without trial expiry or paid-plan upgrade.
- Staging CI and manual browser QA pass; production remains unchanged until explicit approval.

## 10. Immediate blockers / checks
- Confirm Vercel Preview branch scope includes this new branch with VITE_FIREBASE_ENV=staging.
- Confirm staging Firebase Auth provider, authorized preview hostname, default Firestore database, and restrictive rules.
- Confirm GitHub staging Environment WIF provider and service-account secrets before any staging rules deployment.
- No production deploy, production Firestore writes, live payment gateway changes, or production data migration in this phase.

## 11. Stage 1 implementation update (2026-12-19)

Implemented on `feature/universal-business-platform` and included in draft PR #27:
- Added `src/types/universalBusiness.ts` with BusinessProfile, BusinessCategory, UniversalCatalogCategory, UniversalCatalogItem, CustomFieldDefinition, business model/item types, runtime validators, and a legacy restaurant product adapter.
- Added `src/services/universalBusiness.ts` with tenant-scoped Firestore read/write functions for profiles, business categories, catalog categories/items, and custom field definitions. Client-side tenant ID mismatch is rejected before writes.
- Extended `firestore.rules` with strict shape/type validation and tenant-member read / manager-only create-update permissions for the new collections. Hard deletes are denied. Cross-tenant and invalid service-stock writes are covered by emulator tests.
- Added `tests/universal_business_domain.test.ts` and included it in the standard Node test command.
- Added universal collection authorization scenarios to `tests/firestore_rules_integration.test.ts`.

Validation observed:
- TypeScript typecheck and Cloud Functions typecheck completed successfully in the PR CI.
- POS Quality Checks workflow completed successfully, including its Firestore emulator security/persistence test job.
- Vercel Preview for the branch built successfully and returned HTTP 200.
- Full Bugichugi POS CI run #76 completed successfully on implementation commit `bdb99681c5191e46b012b970caa839d54ca140ae`, including Node/Firestore Emulator integration tests, real Firestore Security Rules authorization tests, Vitest, Vite production build, and Cloud Functions typecheck.
- No staging Firestore rules deployment, staging data migration, production deployment, or production data writes have been performed.

Important scope note: this is the domain/repository/security foundation, not yet the user-facing onboarding/catalog UI. Stage 2 will build those screens on top of this foundation. Do not merge PR #26 until the full CI run is green and the rules diff has been reviewed.


## 12. Stage 2 UI implementation update (2026-12-19)

Implemented on `feature/universal-business-platform`:
- Added responsive Business Setup and Universal Catalog screens at authenticated route `/pos/business`, with owner/manager navigation.
- Business Setup captures business name, free-text custom category, PRODUCT/SERVICE/HYBRID model, VAT/service-charge defaults, and timezone.
- Currency uses supported ISO 4217 codes and currency-specific minor-unit precision (e.g. JPY=0, BDT=2, BHD=3). Currency and business model become immutable after initial profile creation to protect historical balances and catalog compatibility.
- Catalog supports product/service items, tenant-defined categories, description, unit, selling/cost prices, and optional product-only stock tracking.
- Added a custom catalog field builder for TEXT, NUMBER, BOOLEAN, DATE, and SELECT fields; item values are stored in tenant-scoped `customAttributes`.
- Catalog creation requires a saved business profile; product/service kind is constrained by the saved business model.
- Firestore rules enforce profile immutability for currency/model, setup-before-catalog, business-model/catalog-kind compatibility, manager-only writes, tenant isolation, schema validation, and no hard deletes.
- Catalog listing includes inactive records so currency locking cannot be bypassed by archiving items.

Validation observed on latest implementation commit `2b07742c57311f03d3407055e8bc3d9e6db74d31`:
- Bugichugi POS CI run #99: TypeScript/ESLint, Node unit + Firestore Emulator tests, real Firestore Security Rules authorization tests, Vitest, Vite production build, and Cloud Functions typecheck all passed.
- POS Quality Checks run #87: TypeScript and Firestore emulator security/persistence tests passed.
- Vercel Preview deployment `dpl_8TbHCcTSrUNaENaueFYi4HJJHzet` is READY for this exact commit.
- Preview root, `/pos/business`, and the lazy-loaded UniversalBusinessPage JS chunk returned HTTP 200; compiled chunk includes business setup, custom-field builder, ISO currency handling, and setup-before-catalog guard.
- Preview environment variable `VITE_FIREBASE_ENV=staging` is scoped only to Preview and branch `feature/universal-business-platform`; no production-scoped environment value was returned.
- PR #27 remains open and draft; no merge has occurred.

Remaining release gates:
- Vercel Authentication Protection prevents a real signed-in browser session from being exercised in this environment. Authenticated Google sign-in, role-specific CRUD, and mobile interaction QA remain pending.
- Firestore rules have been tested in emulators but have NOT been deployed to staging. No staging records were written.
- The universal catalog is not yet wired into the legacy POS counter/invoice flow.
- Full offline persistence/sync integration, universal invoicing/accounting workflows, and end-to-end onboarding remain later stages.
- No production deployment, production Firestore write, production migration, or production configuration change has been performed.


## 13. Staging authorization gate preparation (2026-12-19)

- Corrected `.github/workflows/deploy-firestore-rules-staging.yml` on the feature branch. It now accepts manual dispatch only when the selected ref is exactly `feature/universal-business-platform` and the typed confirmation is exactly `DEPLOY-STAGING`.
- The workflow checks out that exact reviewed feature branch (not `main`), asserts `GITHUB_REF`, hard-pins `FIREBASE_PROJECT_ID=bugichugi-pos-staging`, rejects the known production project ID, runs the Firestore Rules emulator authorization suite before authentication, requires GitHub `staging` environment secrets `GCP_WIF_PROVIDER` and `GCP_STAGING_SERVICE_ACCOUNT`, then deploys only `firestore:rules` to `bugichugi-pos-staging`.
- This removes the previous unsafe mismatch where a workflow run selected from `main` would check out and deploy `main` rules rather than the reviewed feature branch.
- The workflow has NOT been dispatched. The connector available in this session can inspect Actions runs but cannot dispatch a workflow. User must select the feature branch in GitHub Actions and provide the explicit confirmation input.
- No staging deployment, staging write, production deployment, merge, or production configuration change has occurred.
