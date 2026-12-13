# BUGICHUGI POS — Customer Support & Retention SOP

**Support Desk Email:** `hello.bugichugistudio@gmail.com`  
**Operating Timezone:** `Asia/Dhaka` (BST, UTC+6)  
**Escalation Path:** Onboarding Specialist → Support Lead → Engineering / Super Admin

---

## 1. Support Channel Intake & Triage SLAs

| Severity | Definition | First Response Target | Resolution / Mitigation Target |
| :--- | :--- | :--- | :--- |
| **P0 — Counter Blocked** | Authenticated user cannot open POS, cannot sync queued offline orders after outage, or incorrect math/ledger failure | `< 30 minutes` (peak hours 11 AM–11 PM BST) | `< 4 hours` (or immediate offline counter workaround + `Export Diagnostics`) |
| **P1 — Kitchen / Stock Degraded** | KDS display issue, thermal print layout issue, recipe stock discrepancy, staff invite failure | `< 2 hours` | `< 1 business day` |
| **P2 — General / Billing** | Subscription renewal invoice verification, VAT/receipt header tweak, CSV/JSON export help | `< 4 business hours` | `< 2 business days` |

---

## 2. Standard First-48-Hour Onboarding Check-In Flow
1. **Hour 0 (Signup):** Confirm tenant creation, verify Manager/Cashier Google emails are added via **Staff & Roles** (not sharing Owner login).
2. **Hour 24:** Verify at least 1 menu item has BOM recipe quantities + unit costs populated so Historical COGS works (`DashboardPage` checklist item 2).
3. **Hour 48:** Run a **Simulate Offline** drill with cashier (create 1 test order offline, turn online, confirm `SYNCED` state) and practice printing one Z-Report from Finance & Reports.

---

## 3. Incident Diagnosis Protocol (Using Built-In Tools)
When a restaurant reports any issue:
1. Ask Staff/Manager to open **Offline Sync Engine → Export Diagnostics** (`clientTelemetry.ts` JSON report).
2. Review captured structured breadcrumbs (network drops, sync retry failures, unhandled UI errors—no PII or secrets leaked).
3. Verify tenant `subscriptionStatus` in `/admin` (confirm workspace hasn't lapsed into `EXPIRED`/`SUSPENDED`).
4. Never advise clearing browser IndexedDB while `PENDING` or `FAILED` sync items exist in `syncQueue`! Always capture/export diagnostics or flush sync first.

---

## 4. Trial Conversion & Renewal Reminder Cadence
- **Day 7 of Trial:** Automated/manual onboarding review — check order volume and BOM recipe setup; resolve any missing ingredient costs.
- **Day 11 of Trial (`<= 3 days left`):** In-app amber banner appears in `PosLayout` prompting **Request Plan Renewal Invoice**. Support sends polite WhatsApp billing options (bKash/Nagad/Bank transfer).
- **Renewal Verification:** Upon payment confirmation, Central Super Admin opens `/admin` → Billing & Trials → clicks **Mark Paid & Activate** on the `PENDING` invoice, extending `renewalDate` cleanly.

---

## 5. Monthly Retention & QBR Checklist
- Review monthly tenant health indicators in Super Admin: order cadence, open support tickets, and unresolved sync warnings.
- Remind Owner monthly to download a safety snapshot via **Account Profile → Download Full JSON Backup**.
- Collect structured feature feedback for upcoming modules (`02 — Retail POS`, etc.) without overpromising launch dates.
