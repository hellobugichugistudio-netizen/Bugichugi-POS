# BUGICHUGI POS — Customer Support & Retention SOP

**Support Desk Email:** `hello.bugichugistudio@gmail.com`  
**Operating Timezone:** `Asia/Dhaka` (UTC+6)  
**Escalation Path:** Onboarding Specialist → Support Lead → Engineering / Super Admin

> **Internal operating document — not a public SLA.** The response and resolution times below are internal targets only. Do not publish or promise them until a staffed support rota, inbox monitoring, escalation ownership and incident coverage have been confirmed by the founder. The email address is a listed support contact; its monitoring/coverage must be verified before making a public support-hours claim.

---

## 1. Support Channel Intake & Triage Targets

| Severity | Definition | Internal First Response Target | Internal Resolution / Mitigation Target |
| :--- | :--- | :--- | :--- |
| **P0 — Counter Blocked** | Authenticated user cannot open POS, cannot sync queued offline orders after outage, or incorrect math/ledger failure | `< 30 minutes` (target only; staffed coverage required) | `< 4 hours` (target only; mitigation may vary) |
| **P1 — Kitchen / Stock Degraded** | KDS display issue, thermal print layout issue, recipe stock discrepancy, staff invite failure | `< 2 hours` | `< 1 business day` |
| **P2 — General / Billing** | Subscription renewal invoice verification, VAT/receipt header tweak, CSV/JSON export help | `< 4 business hours` | `< 2 business days` |

For every incoming report, record the date/time, workspace identifier, affected role, app version/build, impact, reproducibility and next update owner. Do not collect passwords, OTPs, full payment credentials or unnecessary customer personal data.

---

## 2. Standard First-48-Hour Onboarding Check-In Flow

1. **Hour 0 (Signup):** Confirm tenant/workspace creation and verify Manager/Cashier access through **Staff & Roles** (never share the Owner login).
2. **Hour 24:** Review the customer's catalog/menu setup and confirm any required item/ingredient costs are entered before relying on cost reports.
3. **Hour 48:** Run a safe offline-resilience drill with sample/test data where supported: create one test order, reconnect, and verify the expected sync state. Practice a sales close/report workflow available to the customer's plan.

Do not run test transactions in a live business ledger without the owner's explicit approval and a documented cleanup method.

---

## 3. Incident Diagnosis Protocol (Using Built-In Tools)

When a customer reports an issue:

1. Ask Staff/Manager to open **Offline Sync Engine → Export Diagnostics** (`clientTelemetry.ts` JSON report), if available in their current product build.
2. Review structured breadcrumbs for network drops, sync retry failures and UI errors. Do not ask customers to share secrets or unnecessary personal data.
3. Verify the workspace subscription state through the authorized admin workflow.
4. Never advise clearing browser IndexedDB while `PENDING` or `FAILED` sync items exist in `syncQueue`. Capture/export diagnostics and safely reconcile or flush pending work first.
5. Escalate suspected data-integrity, payment-ledger, cross-tenant access or security issues immediately to Engineering / Super Admin. Preserve relevant logs and avoid editing affected records until the incident owner approves a recovery plan.

---

## 4. Trial Conversion & Renewal Reminder Cadence

- **Day 7 of Trial:** Review onboarding progress, usage questions and missing setup data.
- **Day 11 of Trial:** If the in-app expiry reminder and renewal invoice workflow are enabled in the customer's production build, explain the next steps and available payment-recording methods.
- **Renewal Verification:** A payment should be marked paid only after an authorized person verifies it against the relevant bank/mobile-financial-service evidence. Manual payment recording is not automated merchant gateway verification.
- Do not promise automatic bKash/Nagad/card verification, auto-billing or payment webhooks until the relevant merchant integration is implemented and tested.

---

## 5. Monthly Retention & QBR Checklist

- Review workspace health indicators available to the authorized support role.
- Review open support tickets, unresolved sync warnings and customer feedback.
- Remind the Owner to download a safety snapshot using **Account Profile → Download Full JSON Backup**, if the feature is available in the current production build.
- Collect structured feature feedback. Do not promise roadmap dates or describe Coming Soon verticals as live modules.

---

## 6. Launch Operations Checklist

Before public launch, the founder must confirm:
- A named person is responsible for monitoring the support inbox.
- Support coverage hours and escalation owner are documented.
- P0 incident contact and engineering escalation route are tested.
- Public support response promises, if any, are approved and match actual staffing.
- Customer-facing payment, backup, trial and feature descriptions match the production application.
