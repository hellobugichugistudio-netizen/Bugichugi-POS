# BUGICHUGI POS — Staging Deployment & Pilot Customer Onboarding Guide

**Product:** BUGICHUGI POS (Parent Division: BUGICHUGI DIGITAL)  
**Target Market:** Restaurants, cafes, food shops, and F&B SMEs in Bangladesh (BDT ৳ / `Asia/Dhaka`)

---

## 1. Isolated Staging Environment Setup (Non-Production)

Do **not** test pilot changes against production project `gen-lang-client-0999744249` until QA sign-off is complete.

1. **Create Staging Firebase Project & Named Database:**
   - Provision a dedicated Firebase project (e.g., `bugichugi-pos-staging`) with Google Authentication enabled (`signInWithPopup` + `signInWithRedirect` authorized domain added).
   - Copy `.firebaserc.example` to `.firebaserc` locally and set `"staging"` to the staging project ID.
   - Copy `.env.staging.example` to `.env.staging` and configure `VITE_SETTLEMENT_API_URL` if Blaze Functions are deployed.
2. **Deploy Security Rules & Cloud Functions to Staging Only:**
   ```bash
   firebase use staging
   npm --prefix functions run build
   firebase deploy --only firestore:rules,functions
   ```
3. **Run Local Emulator Verification (Requires JDK 17+):**
   ```bash
   firebase emulators:exec --only auth,firestore "npm test"
   ```
4. **Vercel / Cloudflare Preview Deployment:**
   - Connect branch preview builds on Vercel (`vercel.json` handles SPA rewrites; `public/_headers` preserves COOP `same-origin-allow-popups` for Google Auth popups).
   - Point preview env to the staging Firebase config JSON before inviting pilot outlets.

---

## 2. Pilot Restaurant Onboarding Runbook (First 3–5 Outlets)

Each pilot outlet goes live in under **30 minutes** following this exact sequence:

### Step 1: Super Admin Readiness Check (`hello.bugichugistudio@gmail.com`)
- Verify the platform owner has claimed `/auth/claim-admin` once on the target environment.
- Confirm `01 — Restaurant POS` is `LIVE` in `/admin/products` and 14-day default trial is active in `/admin/platform`.

### Step 2: Owner Google Sign-In & Workspace Provisioning
- Outlet owner visits `/auth/register`, signs in with their verified Google account, enters:
  - Business Name, Dhaka/Bangladesh address, phone (`+880`), VAT rate (`500` bps = `5.00%` or outlet rate), service charge (`500` bps = `5.00%` dine-in), and receipt footer.
- System atomically provisions: `tenants/{tenantId}`, `tenants/{tenantId}/members/{uid}` (`OWNER`), `billingInvoices` (`TRIAL`), 4 default menu categories, and 4 default dining tables (`T-01` to `T-04`).

### Step 3: Menu, Recipe BOM & Opening Inventory Setup
- Inside `/pos` Dashboard **First-Run Workspace Setup Checklist**:
  - Either load the **Bangladeshi Starter Menu** (5 dishes + 6 ingredients with validated unit BOMs) OR enter custom menu items in `/pos/menu` and ingredients in `/pos/inventory`.
  - Confirm every sellable menu item has a linked recipe (`ingredientId`, `unit`, `quantity`) so historical COGS snapshots compute as `VERIFIED` instead of `LEGACY_ESTIMATE`.
  - Download an immediate baseline JSON backup from **POS -> Account Profile**.

### Step 4: Floor Plan & Staff RBAC Invites
- Customize table numbers (`T-01`, `T-02`, VIP/Rooftop sections) in `/pos/tables`.
- Invite cashiers (`CASHIER`), kitchen staff (`KITCHEN_STAFF`), and floor managers (`MANAGER`) by their exact individual Google email in `/pos/staff`. Each member signs in with Google on their own device and auto-claims their scoped role.

### Step 5: Live Offline + Print Dry Run (Pre-Service Gate)
1. Toggle **Simulate Offline** in the top POS header.
2. Create 1 Dine-In held order (`T-01`) + advance ticket through Kitchen Display (`/pos/kitchen`) + print thermal KOT (`80mm`/`58mm` receipt modal).
3. Settle remaining balance in `/pos/counter` with split Cash + manual bKash ref.
4. Disable **Simulate Offline**, verify `/pos/sync` drains `Pending Queue` to `0`, and confirm Z-Report totals in `/pos/reports`.
