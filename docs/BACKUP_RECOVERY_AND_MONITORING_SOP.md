# BUGICHUGI POS — Backup, Disaster Recovery & Monitoring SOP

**Product:** BUGICHUGI POS (Parent Division: BUGICHUGI DIGITAL)  
**Target Firebase Project:** `gen-lang-client-0999744249`  
**Firestore Database ID:** `ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd`  
**Timezone Standard:** `Asia/Dhaka` (`UTC+06:00`)

---

## 1. Recovery Objectives (RPO & RTO)

| Tier / Scenario | RPO (Max Data Loss) | RTO (Max Recovery Time) | Primary Mechanism |
| :--- | :--- | :--- | :--- |
| **Terminal Browser Crash / Power Cut** | `0` transactions | `< 15 seconds` (browser reopen) | IndexedDB durable queue (`bugichugi_pos_offline_v1`) + UUID `clientUuid` / `idempotencyKey` |
| **Outlet Internet Outage** | `0` transactions (with warning on catalog >24h old) | Immediate local continuity | Offline counter checkout, local receipt/KOT printing, queued `SETTLE_ORDER` & `CREATE_ORDER` |
| **Accidental Tenant Menu/Recipe Edit** | Last manual JSON export (daily recommended) | `< 10 minutes` | `AccountProfilePage` Backup Export + `POST /pos/restore-catalog` atomic restore |
| **Cloud Firestore Disaster / Corruption** | `24 hours` (scheduled daily export) | `< 2 hours` | Google Cloud Firestore managed scheduled export to GCS bucket |

---

## 2. Automated Cloud Firestore Backups (GCP CLI / Console Setup)

> **Blocker Note:** Managed Firestore scheduled exports require a Cloud Storage bucket and Cloud Scheduler / Blaze billing permissions on GCP project `gen-lang-client-0999744249`.

1. **Create Regional GCS Backup Bucket (Asia-South1 / Multi-Region Asia):**
   ```bash
   gsutil mb -p gen-lang-client-0999744249 -l asia-south1 gs://bugichugi-pos-firestore-backups/
   ```
2. **Schedule Daily 03:00 AM BST (`Asia/Dhaka`) Export of Named Database:**
   ```bash
   gcloud firestore backups schedules create \
     --database='ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd' \
     --recurrence=daily \
     --retention=30d
   ```
   Or trigger an on-demand managed export prior to any major schema change:
   ```bash
   gcloud firestore export gs://bugichugi-pos-firestore-backups/$(date +%Y-%m-%d) \
     --database='ai-studio-bugichugipos-6b357534-8802-4133-8384-6ccfd193f8fd'
   ```
3. **Never delete historical collections:** Orders, `paymentLedger`, `movements`, `billingInvoices`, and `auditLogs` have `allow delete: if false;` in `firestore.rules`.

---

## 3. Tenant-Level Self-Service Catalog Backup & Restore

Owners and Managers can export and restore their restaurant's operational catalog directly inside **POS -> Account Profile**:
1. **Export:** Downloads JSON containing `categories`, `ingredients`, `products` (including recipes, variations, and add-ons), and `tables`.
2. **Restore:** Uses `restoreCatalogBackup` (`POST /pos/restore-catalog`) to idempotently upsert categories, ingredients, products, and missing tables and records a `CATALOG_RESTORE` audit event.
3. **Recommended Cadence:** Export before every major seasonal menu price update or ingredient recipe revision.

---

## 4. Offline Queue & Payment Ledger Reconciliation Runbook

1. **Detecting Unsynced Terminals Before Closing Shift (Z-Report):**
   - Check the top header sync pill (`Cloud • N Unsynced` or `Sync Failed • N Retry Required`) and open **Offline Sync Engine (`/pos/sync`)**.
   - Never close/clear browser site data on a POS terminal while `Pending Queue > 0` or `Failed / Retry > 0`.
2. **Recovering a `FAILED` Queue Item:**
   - Review `lastError` and the **Diagnostics Log** inside `/pos/sync` (contains sanitized error messages without PII or secrets).
   - Common causes: expired trial/subscription status, deleted menu product referenced in offline cart, or non-cash overpayment validation error.
   - Click **Retry Sync** once the underlying condition is resolved. Firestore `idempotency/{clientUuid}` and `settlementRequests/{idempotencyKey}` guarantee duplicate retries cannot double-deduct stock or double-charge payments.
3. **Reconciling Cash & MFS Counter Records:**
   - Every cash/bKash/Nagad/card/bank entry writes an immutable document in `tenants/{tenantId}/paymentLedger/{ledgerId}` with `verificationStatus = 'MANUAL_RECORDED'` and cashier UID/timestamp.
   - Compare EOD Z-Report payment totals against physical cash drawer count + merchant bKash/Nagad statement app before signing off shift.

---

## 5. Error Monitoring & Health Checks

1. **Client Diagnostics:**
   - Runtime UI crashes are captured by `ErrorBoundary` and logged to `src/services/clientTelemetry.ts` (sanitized local ring buffer, max 50 events, exportable from `/pos/sync`).
2. **Cloud Functions Health Probe:**
   - Deploy `functions/` (`health`, `settleOrderPayment`, `paymentGatewayWebhook`) to Firebase Blaze and configure Uptime Checks in Cloud Monitoring polling `GET /health` every 5 minutes.
3. **Production Error Reporting (Recommended Post-Pilot):**
   - Add Sentry browser SDK (`@sentry/react`) using a public DSN via `VITE_SENTRY_DSN` with PII scrubbing (`beforeSend` stripping `email`, `phone`, `authorization`) once commercial pilot onboarding begins.
