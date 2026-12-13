# BUGICHUGI POS — Bangladesh SaaS Pricing Strategy

**Status:** Proposed Commercial Pricing Analysis — Pending Founder Approval  
**Target Market:** Restaurants, cafes, fast-food outlets, cloud kitchens, and SME F&B groups in Bangladesh (`BDT ৳`, `Asia/Dhaka`)  
**Live Application Baseline (`/src/services/platformDefaults.ts`):** Starter `৳499/mo`, Growth `৳999/mo`, Professional `৳1,999/mo`, Enterprise `Custom` (**UNMODIFIED** in code until commercial pricing sign-off).

---

## 1. Competitive Benchmark Analysis (Bangladesh F&B POS Market)

| Vendor / Segment | Typical Monthly Price (BDT) | Setup / Training Fee | Core Positioning & Gaps |
| :--- | :--- | :--- | :--- |
| **Budget Entry Tools** (Rosuii Starter, Posware, Chilly POS) | `৳500 – ৳1,000 / mo` | `৳2,000 – ৳3,000` | Low monthly entry but limited Kitchen Display, weak recipe BOM stock deduction, or fragile browser storage during internet drops. |
| **Mid-Market F&B Suites** (SigmaTurn, FlexifyDine Basic/Advanced, Restora Core) | `৳1,499 – ৳2,500 / mo` | `৳3,000 – ৳5,000` | Full KOT/KDS + VAT + table service. Offline reliability varies significantly; add-on waiter/KDS modules often cost extra. |
| **Multi-Branch / ERP Tiers** (FlexifyDine Ultimate, Restora Top Tier, AllofBD) | `৳4,000 – ৳8,000+ / mo` | Custom | Multi-branch reporting, central stock & supplier ledgers, priority SLAs. |

---

## 2. Live Configured Pricing vs. Proposed Commercial Tiers

> **Important Safeguard:** The currently deployed pricing constants in `/src/services/platformDefaults.ts` (`৳499 / ৳999 / ৳1,999`) remain **live and unchanged** until explicit commercial approval.

| Tier | Current Live Code Price (`platformDefaults.ts`) | **Proposed Commercial Rate (Pending Approval)** | Target Buyer Profile | Recommended Guardrails & Entitlements |
| :--- | :--- | :--- | :--- | :--- |
| **Starter** | `৳499 / mo` | **`৳990 / mo`** (`৳9,900 / yr` with 2 months free) | Single-counter takeaway stalls, kiosks, small coffee shops (1 branch, ≤5 staff) | POS Counter, BDT minor-unit VAT, thermal receipt printing, IndexedDB offline queue, Z-report, up to 150 menu items. |
| **Growth** *(Anchor)* | `৳999 / mo` | **`৳1,990 / mo`** (`৳19,900 / yr` with 2 months free) | Dine-in restaurants, casual cafes, cloud kitchens (1–2 branches, ≤20 staff) | Everything in Starter + Table Floor Plan, Kitchen Display System (KDS), BOM Recipe Costing & Historical COGS, Suppliers & POs, Customer CRM & Loyalty. |
| **Professional** | `৳1,999 / mo` | **`৳3,990 / mo`** (`৳39,900 / yr` with 2 months free) | Growing dining groups & multi-outlet franchises (up to 10 branches, unlimited staff) | Everything in Growth + Multi-Branch consolidated analytics, priority diagnostics/backup restore, dedicated WhatsApp SLA, upcoming Retail/Inventory cross-module eligibility. |
| **Enterprise** | `Custom` | **Custom Quote** (`৳7,500+ / mo` indicative baseline) | Food courts, nationwide chains, hotel F&B groups (10+ outlets) | Custom onboarding migration, SLA contract, dedicated merchant gateway webhook setup, custom BI exports. |

---

## 3. Recommended Onboarding, Trial & Billing Policy

1. **14-Day Free Trial (Zero Card Required):**
   - Full access to `01 — Restaurant POS` workspace via verified Google Sign-In.
   - Automated near-expiry warning banner surfaces inside `PosLayout` when `<= 3 days` remain, paired with a direct **Request Plan Renewal Invoice** workflow.
2. **Optional White-Glove Setup Fee (`৳2,500` one-time — waived on Annual prepay):**
   - Covers menu CSV/item entry, BOM recipe ingredient setup, VAT/service charge configuration, and 1-hour Bangla/English staff training via Google Meet or on-site (Dhaka Metro).
3. **Annual Billing Incentive:**
   - Configuring `annualDiscountPercent: 17` (~2 months free) in Central Super Admin (`/admin` → Platform Settings) lowers churn and funds upfront support/onboarding CAC.
4. **Pilot Cohort Discount Strategy (First 10 Dhaka Pilot Outlets):**
   - Offer 3 months at locked Starter/Growth founding-partner pricing (`৳499` / `৳999` current live tiers) in exchange for structured QA feedback and verifiable operational case studies once active.
