# BUGICHUGI POS — Pilot QA Test Plan & Bug Triage Workflow

**Scope:** First 3–5 Commercial Pilot Outlets (Bangladesh Restaurants, Cafes & F&B SMEs)  
**Target Standard:** Zero accounting drift, zero cross-tenant leakage, zero lost offline orders.

---

## 1. End-to-End Pilot QA Acceptance Matrix

| ID | Test Area | Precondition | Steps & Expected Result | Pass Criteria |
| :--- | :--- | :--- | :--- | :--- |
| **QA-01** | **Auth & Super Admin Lockdown** | Clean browser session | Sign in with non-owner verified Gmail; navigate to `/admin`. | Redirected out of `/admin`; `/admin/*` calls return `403`. Only `hello.bugichugistudio@gmail.com` enters `/admin`. |
| **QA-02** | **Tenant Isolation** | Two distinct tenants A & B | Owner A fetches `/pos/bootstrap`, attempts read/write targeting Tenant B doc ID. | Zero Tenant B records leak; Firestore Rules return `permission-denied`. |
| **QA-03** | **Staff Invite Auto-Claim & RBAC** | Owner invites Cashier + Kitchen email | Cashier signs in -> can ring & settle bills, blocked from `/pos/staff`, `/pos/menu`, `/pos/settings/payments`. Kitchen signs in -> KDS & Inventory only, blocked from settling payments (`403`). | Roles enforced both in UI routes (`RouteGuards`) and `firestoreData.ts` / `firestore.rules`. |
| **QA-04** | **Dine-In Split Tender & Change** | `T-01` available, Vat 5%, Svc 5% | Order ৳1,000 item (Total ৳1,100). Pay ৳500 `BKASH` + ৳700 `CASH`. | `status = PAID`, `paymentStatus = PAID`, `changeMinor = 10000` (৳100), `T-01` released, 2 `paymentLedger` rows (`MANUAL_RECORDED`). |
| **QA-05** | **Non-Cash Overpayment Guard** | Open tab balance ৳440 | Attempt settling ৳500 via `BKASH`/`NAGAD`/`CARD`. | Rejected cleanly (`400`); error message explains non-cash cannot exceed remaining balance due. |
| **QA-06** | **Partial -> Full Settlement & Single Loyalty** | Linked CRM guest `10` pts, ৳440 tab | Settle ৳200 `BKASH` -> check `paymentStatus = PARTIALLY_PAID` & points still `10`. Settle remaining ৳240 `CASH` -> `PAID`, points `14` (not doubled). | Loyalty awarded once; duplicate click with same `idempotencyKey` deduplicates (`deduplicated: true`). |
| **QA-07** | **Offline Create -> KDS -> Settle -> Sync** | Enable `Simulate Offline` | Create held Dine-In order, bump KDS to `PREPARING`, settle bill offline, reload browser tab, re-enable online & click **Sync Now**. | Local IndexedDB survives reload; sync resolves temp ID to Firestore `orderId`, `Pending Queue = 0`, zero duplicate stock deductions. |
| **QA-08** | **Recipe Costing & Void Stock Reversal** | Beef `৳600/kg`, 200g/burger | Sell 2 burgers, raise Beef to `৳850/kg`, void Order 1 (`reverseStock: true`). | Order 1 COGS stays `৳300` (frozen snapshot); stock reverses `+0.4 kg` using frozen order recipe breakdown. |
| **QA-09** | **Subscription Expiry Enforcement** | Tenant `SUSPENDED` or `EXPIRED` | Attempt new order or payment settlement. | Banner shown in `PosLayout`; write fails cleanly (`403`) without corrupting existing orders. |
| **QA-10** | **Receipt / KOT Thermal Print** | Paid & active orders | Open Receipt & KOT views inside `ReceiptModal`. | Correct `BDT ৳` totals, VAT/SVC lines, manual MFS note (`MANUAL_RECORDED`), clean 80mm thermal layout. |

---

## 2. Pilot Bug Severity & Escalation SLA

| Severity | Definition | Response Target | Containment Action |
| :--- | :--- | :--- | :--- |
| **P0 (Critical)** | Lost order, double stock deduction, cross-tenant exposure, payment ledger mismatch, or crash blocking checkout | `< 30 minutes` | Freeze deployment, instruct outlet to export diagnostics JSON (`/pos/sync`) + catalog backup, hotfix on staging first. |
| **P1 (High)** | Single non-blocking feature broken (e.g., PO receive, CRM edit, KDS chime), slow query, offline sync retry error | `< 4 business hours` | Document workaround, capture failing `clientUuid`/diagnostics, patch in next verified CI build. |
| **P2 (Normal)** | UI alignment on mobile/tablet, copy typo, CSV formatting enhancement | Next weekly sprint | Track in backlog with screenshot & browser viewport dimensions. |

---

## 3. Pilot Bug Intake Template

```text
Title: [Outlet Name] Short description of issue
Severity: P0 / P1 / P2
Route & Role: e.g. /pos/counter · CASHIER
Connectivity State: Online / Simulated Offline / Browser Offline
Steps to Reproduce:
1. ...
2. ...
Expected vs Actual:
Attachments: Diagnostics JSON from /pos/sync + Console screenshot (no customer PII/tokens)
```
