# BUGICHUGI POS — Commercial Production Readiness Checklist

**Product:** BUGICHUGI POS (Parent Division: BUGICHUGI DIGITAL)  
**Scope:** Gate required before graduating from Pilot (3–5 outlets) to Open Commercial Launch.

---

## 1. Security & Data Isolation Gates
- [x] `firestore.rules` default-deny fallback (`match /{document=**} { allow read, write: if false; }`) verified by ESLint rules plugin.
- [x] `SUPER_ADMIN` strictly locked to `hello.bugichugistudio@gmail.com` with `email_verified == true` and atomic one-time `platformMeta/adminClaim`.
- [x] Zero demo sandbox routes, buttons, or synthetic data in `src/` (enforced by automated test regex guard).
- [x] Immutable `paymentLedger` and `settlementRequests` subcollections; client SDK cannot write `verificationStatus = 'VERIFIED'`.
- [x] No secrets, private keys, or Firebase Admin credentials in browser bundle (`VITE_*` clean).
- [ ] **External Blocker:** Run `firebase emulators:exec --only auth,firestore "npm test"` in an environment with JDK 17+ to execute live emulator rule assertions.
- [ ] **External Blocker:** Deploy hardened `firestore.rules` and `functions/` (`health`, `settleOrderPayment`, `paymentGatewayWebhook`) on Firebase Blaze plan and set `VITE_SETTLEMENT_API_URL`.

## 2. Financial & Offline Engine Gates
- [x] Integer paisa minor-unit math (`subtotal`, item/bill discounts, VAT, dine-in service charge, change due).
- [x] Phase 01.1 historical recipe cost snapshots (`evaluateProductRecipeCost`) frozen on order creation and preserved on refund/void stock reversals.
- [x] IndexedDB offline queue supports `CREATE_ORDER`, `UPDATE_KITCHEN_STATUS`, and `SETTLE_ORDER` with ID mapping and reload durability.
- [x] >24-hour cached catalog staleness banner displayed in POS Counter & Offline Sync Engine.
- [x] Non-cash overpayment blocked; duplicate settlement replays deduplicated via `idempotencyKey`.

## 3. Infrastructure, CI/CD & Backups Gates
- [x] GitHub Actions CI workflow (`.github/workflows/ci.yml`) runs `npm run lint`, `npm test`, `npm run test:vitest`, `npm run build`, and `functions` build.
- [x] Route-level lazy loading (`React.lazy` + `Suspense`) splits initial JS bundle cleanly.
- [x] Isolated staging templates created (`.env.staging.example`, `firebase.json`, `.firebaserc.example`).
- [ ] **External Blocker:** Enable daily scheduled Cloud Firestore GCS exports (`gcloud firestore backups schedules create`) once billing & bucket permissions are granted.
- [ ] **External Blocker:** Configure production Sentry DSN (`VITE_SENTRY_DSN`) and Cloud Monitoring uptime alert on `/health`.

## 4. Commercial, Legal & Support Readiness Gates
- [x] Honest status separation: only `01 — Restaurant POS` is `LIVE`; products `02–10` marked `COMING_SOON`; `PaymentSettingsPage.tsx` clearly marked placeholder (`Coming Soon`).
- [ ] **Commercial Decision Required:** Approve proposed Bangladesh SaaS pricing adjustments (`docs/BANGLADESH_SAAS_PRICING_STRATEGY.md`) before changing `DEFAULT_SUBSCRIPTION_PLANS`.
- [ ] **External Blocker:** Provision live bKash Tokenized Checkout & Nagad Merchant API credentials if automated MFS verification is required beyond counter `MANUAL_RECORDED` mode.
