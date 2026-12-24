# QA Evidence — 2026-12-24 (branch fix/qa-staff-invitation-sharing)

## Build/test status at HEAD 4950bb1 (fix/qa-staff-invitation-sharing, 3 commits ahead of main)
- branch: fix/qa-staff-invitation-sharing (clean tree)
- HEAD SHA: 4950bb10368e96968d2fbe4c808a41f729029302 (fix/qa-staff-invitation-sharing, 3 commits ahead of main 6a9d04d)
- commits ahead of main: 3 (2c1ddb6, c51f6fd, 4950bb1)
- bun run check:cloudflare-runtime: PASS (60 modules, no Firebase runtime imports)
- bun run lint: PASS
- bun run test: 57 pass / 0 fail / 1 skipped
- bun run test:worker: 40/40 PASS
- bun run test:vitest: 41/41 PASS (5 files)
- bun run build: PASS -> dist/index-DcTkMmu4.js (57.47 kB gzip 16.81 kB)
- PR #48: OPEN, DRAFT, NOT MERGED, head c51f6fd, base 6a9d04d, 1 file (+42/-2)
- Presenter lockup FIXED (this session): src/pages/public/LandingPage.tsx line 59 changed from "BUGICHUGI DIGITAL PRESENTS" to "BUGICHUGI STUDIO PRESENTS"; tests/public_website.test.tsx line 88 updated to match. Re-validated: lint PASS, test 57/0/1 skipped, vitest 41/41, worker 40/40, build PASS.

## Live QA probe findings (2026-12-24)
- https://f80b5ff4.bugichugi-pos-qa-preview.pages.dev/ -> HTTP 200
- /api/health -> {"ok":true,"service":"bugichugi-pos-api","database":"d1"}
- /api/auth/google/nonce (POST) -> 200 with nonce (expiresAt ~2026-12-23T17:21:54Z)
- /api/auth/me -> 401 {"error":"Authentication required."}
- /api/pos/bootstrap -> 401; /api/workspaces/bootstrap -> 401; /api/staff -> 401
- /api/auth/google POST {} -> 401 {"error":"Google credential is invalid."}
- /api/auth/bootstrap GET -> 401; OPTIONS -> 204
- Direct Worker hostname bugichugi-pos-qa-api.hello-bugichugi-studio.workers.dev does not resolve (curl exit 6)
- Stable alias https://fix-pos-presenting-brand-stu... returns 403 to default urllib UA, 200/204 to browser UA

## CORS anomaly (BLOCKER for browser login)
- OPTIONS on /api/auth/google/nonce returns 204 with Access-Control-Allow-Origin: https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev for EVERY tested Origin, including disallowed (https://evil.example) and all allowed QA origins.
- The live Worker appears to echo a single fixed origin regardless of the request Origin, and never returns the request origin itself.
- This is a security/functional anomaly: the browser's credentialed flow expects the request Origin to be echoed; the current behavior will break credentialed cross-origin requests and may indicate the live Worker is not the repo Worker (repo allowlist = bugichugi-pos-preview.pages.dev + migration-cloudflare-clean-s...).
- No repo file references bugichugi-pos-qa-* names; repo Worker is named bugichugi-pos-clean-staging-api with D1 bugichugi-pos-clean-staging. The live QA deployment target is not represented in this repository.

## PR #48 not served by live QA previews (BLOCKER for invitation E2E)
- StaffManagementPage chunks from both previews (StaffManagementPage-B15s6p4h.js, StaffManagementPage-X72Rwaat.js) are HTTP 200 but contain ZERO of: 'Do not retry', 'Invitation created', 'inviteToken', 'showInviteToken', 'Copy Token', 'Copy Invitation Link'.
- Entry bundle (index-DzSmf7Dv.js, 57505 bytes) also contains zero of those strings; contains '/api/auth/google/nonce' (1), '/api/auth/bootstrap' (1), 'hello.bugichugistudio@gmail.com' (1, as supportEmail), 'hello@bugichugistudio@gmail.com' (0).
- Conclusion: live QA previews serve a pre-PR build. Invitation E2E (priority C) cannot be verified until PR head is deployed to the QA preview.

## Owner identity gap
- QA D1 Owner email per handover: hello@bugichugistudio@gmail.com
- Live bundle supportEmail: hello.bugichugistudio@gmail.com (dot-separated)
- Repo grep: no file contains hello@bugichugistudio@gmail.com
- Strict Super Admin lock test asserts hello.bugichugistudio@gmail.com (dot-separated) is the only verified owner
- Resolution required: confirm which Google account actually owns the QA tenant before any login test; do not change OAuth/CORS/D1 records speculatively.

## Firebase legacy status
- Active architecture is Cloudflare-only; firebase-applet-config.json and firebase-applet-config.staging.json contain live-looking web credentials (apiKey/appId/clientId for project gen-lang-client-0999744249) committed in repo.
- Two root zips (bugichugi-pos-production-cloudflare.zip, bugichugi-pos-real-business-cloudflare.zip) ~1.2MB each, identical size, unverified provenance.
- Removal is phase D: do not delete until replacement/tests proven; bun run test still includes firestore_rules_emulator test (passes/skipped).

## Presenter lockup
- FIXED: "BUGICHUGI STUDIO PRESENTS" confirmed at src/pages/public/LandingPage.tsx line 59 (was "BUGICHUGI DIGITAL PRESENTS" — constraint violation). Line 62 "AI-Powered Solutions. Smarter Technology." correct. Never "BUGICHUGI DIGITAL PRESENTS".

## Priority E — Offline-first verification (code-level, HEAD 4950bb1)
- Runtime IndexedDB unavailable in jsdom (no fake-indexeddb installed); no new dependency added. Verification performed against source + existing assertions.
- Confirmed in src/context/PosContext.tsx:
  - isEffectivelyOnline = browserOnline && !simulateOffline && backendConnected (line 162).
  - loadLocalState hydrates tenant/categories/products/tables/ingredients/customers from CachedTenantCatalog + catalogCachedAt; localOrders + syncQueue by tenant (lines 176-193).
  - refreshData: when offline, merges localOrders into orders without calling /pos/bootstrap; when online, writes saveCatalogSnapshot after bootstrap, deletes localOrders whose clientUuid exists on server (idempotent dedup), merges pending locals (lines 195-265).
  - createOrder offline branch: persists saveLocalOrder + enqueueSyncItem(CREATE_ORDER, PENDING), applies offline stock deductions via roundIngredientQuantity with Math.max(0,...), DINE_IN table -> OCCUPIED/activeOrderId, catalogCachedAt stamped on cost snapshots, missing product -> UNAVAILABLE snapshot with zero stock deductions + warning (lines 708-775).
  - processSyncQueue: single-flight (syncingRef), 5-min capped exponential backoff, FAILED -> nextRetryAt, auto-retry setTimeout to earliest nextRetryAt, CREATE_ORDER -> /sync then /pos/orders/:id/settle with idempotencyKey stl_${clientUuid}, refreshData on any sync success (lines 307-460).
- Server-side idempotency verified in tests/cloudflare_worker.test.mjs (40/40 PASS): order creation clientUuid dedup (deduplicated false->true, 409 on conflicting clientUuid, stock unchanged), settlement idempotencyKey dedup with SHA-256 fingerprint (409 on mismatch, table release, ledger entries).
- Conclusion: offline-first path is implemented and server-idempotent; runtime browser exercise remains pending (priority F) due to no installed IndexedDB polyfill in test env.

## Priority F — Browser/RBAC/print/KOT/Super Admin/a11y QA (HEAD 4950bb1)
- Automated jsdom suite (bun run test:vitest): 41/41 PASS across 5 files, covering:
  - Route guards: RequireAuthenticatedGoogle, RequirePosAuth, RequireWorkspaceRoles, RequireSuperAdmin (tests/route_guards.test.tsx).
  - Role dashboards: Owner/Admin/Manager/Cashier/Staff role-specific views (tests/role_dashboard.test.tsx).
  - ReceiptModal 80mm/58mm thermal width switching + BDT formatting + Print Receipt/KOT (tests/receipt_and_pos_qa.test.tsx).
  - OfflineSyncPage honest notices + sync retry (tests/receipt_and_pos_qa.test.tsx).
  - PaymentSettingsPage placeholder boundary (disabled gateway buttons) (tests/receipt_and_pos_qa.test.tsx).
  - SuperAdminWorkspace error recovery card + retry (tests/receipt_and_pos_qa.test.tsx).
- Cloudflare transport: credentials:'include', cache:'no-store', /api prefix (tests/cloudflare_transport.test.tsx).
- Public website: LandingPage lockup, footer, SEO, 404, auth modal (tests/public_website.test.tsx).
- Not available in this environment: Lighthouse CLI, axe-core, Playwright/Puppeteer. No lighthouse or axe-core binary found; no browser automation dependency installed. Manual browser QA (RBAC click-through, print preview, a11y audit, Lighthouse scores) remains pending and requires a live QA preview deploy of PR head + owner browser session.
- Recommendation: run manual Lighthouse + axe in Chrome DevTools against the PR-head QA preview once priority 3 (deploy PR head to QA) is approved. No code changes required from this automated pass.

## Publish-readiness checklist (remaining)
1. Owner supplies exact Google login error screenshot (address bar + error text, secrets hidden).
2. Owner confirms which Google account owns QA D1 tenant (dot vs no-dot).
3. Owner approves deploying PR #48 head to QA preview (no production).
4. Resolve/identify live Worker CORS allowlist (why it echoes a fixed origin; whether live Worker is QA Worker at all).
5. Run cashier invitation E2E on PR-head QA build.
6. RBAC/print/KOT/Super Admin/a11y/Lighthouse/browser QA (priority F) — automated jsdom pass 41/41; manual Lighthouse/axe/browser QA pending (no tooling in this env; needs PR-head QA deploy + owner browser session).
7. All checks on exact final commit 4950bb1 — PASS (check:cloudflare-runtime 60 modules; lint PASS; test 57/0/1 skipped; worker 40/40; vitest 41/41 5 files; build PASS dist/index-DcTkMmu4.js 57.47 kB gzip 16.81 kB). QA evidence report updated. DONE.
8. Owner sign-off only; production deployment stays disabled (priority H).
