# BUGICHUGI POS — Bangladesh Payment Gateway Integration Specifications

**Scope:** Architecture specification for transitioning bKash, Nagad, SSLCommerz, and Bank Reconciliation from today's honest `MANUAL_RECORDED` counter ledger into authoritative server-verified merchant settlement (`VERIFIED`) via Firebase Cloud Functions (`functions/src/index.ts`).

> **Current Implementation Reality:** Counter payments (`CASH`, `BKASH`, `NAGAD`, `CARD`, `BANK_TRANSFER`) and subscription renewal invoice requests currently record `verificationStatus: 'MANUAL_RECORDED'` or `'PENDING'` without impersonating live merchant gateway verification. External merchant credentials are **never** stored in browser code.

---

## 1. bKash Tokenized Checkout API (Subscription & Counter QR/Checkout)

### Required Merchant Prerequisites
- Registered bKash Merchant Account + Trade License + TIN/BIN + Bank Settlement Account.
- Credentials stored solely in Firebase Functions Secrets / Google Secret Manager (`defineSecret`):
  - `BKASH_APP_KEY`
  - `BKASH_APP_SECRET`
  - `BKASH_USERNAME`
  - `BKASH_PASSWORD`
  - `BKASH_BASE_URL` (Sandbox vs Production)

### Server-Side Flow (Cloud Function)
1. **Token Grant & Refresh (`/tokenized/checkout/token/grant`):** Cache short-lived `id_token` securely in server memory or restricted Firestore admin-only config; never return to client.
2. **Create Payment (`createBkashCheckoutSession` callable):**
   - Validate authenticated caller + `tenantId` membership + `amountMinor` against order/invoice document (`amountBdt = (amountMinor / 100).toFixed(2)`).
   - Call `/tokenized/checkout/create` with `merchantInvoiceNumber = clientUuid` or `invoiceNumber` and `callbackURL` pointing to `paymentGatewayWebhook`.
3. **Execute & Verify (`executeBkashPayment`):**
   - Receive `paymentID` callback -> call `/tokenized/checkout/execute`.
   - Confirm `transactionStatus === 'Completed'` and `Number(amount) * 100 === expectedAmountMinor` + `trxID` presence.
   - Inside Firestore Transaction: write `paymentLedger` entry with `verificationStatus: 'VERIFIED'`, `providerRef: trxID`, and atomically update `order.paidMinor` / `billingInvoice.status = 'PAID'`.

---

## 2. Nagad Merchant Checkout API

### Required Merchant Prerequisites
- Nagad Merchant ID + Merchant Public/Private RSA-2048 Signing Keys stored in Secret Manager (`NAGAD_MERCHANT_ID`, `NAGAD_PRIVATE_KEY`, `NAGAD_PG_PUBLIC_KEY`).

### Server-Side Flow
1. Generate encrypted & SHA256withRSA-signed `sensitiveData` payload server-side with `dateTime` in `Asia/Dhaka` (`YYYYMMDDHHmmss`).
2. Call `/api/dfs/check-out/initialize/{merchantId}/{orderId}` and `/complete/{paymentReferenceId}`.
3. Verify callback via `/api/dfs/verify/payment/{paymentRefId}` server-to-server (never trust query-string redirect params alone).
4. Record `VERIFIED` ledger document only after server verification confirms `status === 'Success'` and exact BDT minor-unit amount match.

---

## 3. SSLCommerz (Visa / Mastercard / Amex / Mobile Wallets Fallback)

### Required Prerequisites
- SSLCommerz `STORE_ID`, `STORE_PASSWORD` stored as Cloud Functions secrets (`SSLCOMMERZ_STORE_ID`, `SSLCOMMERZ_STORE_PASSWD`).

### IPN Webhook Security (`paymentGatewayWebhook`)
1. Receive IPN POST (`val_id`, `tran_id`, `amount`, `currency`, `verify_sign`, `verify_key`).
2. Verify HMAC/MD5 `verify_sign` signature against `STORE_PASSWORD`.
3. Execute **Order Validation API** (`validator/api/validationserverAPI.php?val_id=...`) server-to-server.
4. Assert `status === 'VALID' || status === 'VALIDATED'`, `currency === 'BDT'`, `Math.round(Number(currency_amount) * 100) === expectedAmountMinor`.
5. Deduplicate on `paymentLedger/{val_id}` (idempotent webhook replay safety) before writing `VERIFIED`.

---

## 4. Subscription Renewal Settlement Lifecycle (Phase 2 Hybrid Flow)

Until automated bKash/SSLCommerz SaaS billing keys are provisioned:
1. Tenant Owner/Manager clicks **Request Plan Renewal Invoice** inside POS (`PosLayout` or `AccountProfilePage`).
2. Client writes `billingInvoices/{id}` with `status: 'PENDING'` + `supportTickets/{id}` (`priority: 'HIGH'`, optional TrxID reference).
3. Super Admin verifies incoming bKash/Nagad/Bank deposit manually on their bank/merchant statement, then clicks **Mark Paid & Activate** inside `/admin` → Billing (`PATCH /admin/invoices/:id`).
4. Once Cloud Functions Blaze billing + merchant secrets are enabled, step 3 becomes automated via `paymentGatewayWebhook` updating `billingInvoices/{id}` to `PAID` and extending `tenant.renewalDate`.
