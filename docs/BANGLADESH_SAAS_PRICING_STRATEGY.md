# BUGICHUGI POS — Bangladesh SaaS Pricing Strategy

**Status:** Commercial pricing proposal — pending founder approval  
**Currency:** BDT (৳)  
**Product scope:** Restaurant POS is the current commercial product. Other vertical products remain Coming Soon until separately approved and released.

> **Important distinction:** The repository's current default plan configuration is not proof that every plan, price, entitlement or trial is active in the live production environment. Verify the production application and billing workflow before publishing prices or accepting payment. Do not change pricing constants or platform settings without explicit founder approval.

---

## 1. Current repository default plan configuration

The current `src/services/platformDefaults.ts` defines these defaults:

| Plan | Configured monthly price | Configured scope / notes |
| :--- | ---: | :--- |
| Free | ৳0 | Core POS, billing, business setup and basic sales records; one branch; basic team access; selected offline workflows |
| Starter | ৳499/mo | Basic POS, billing, menu management and sales reports; one branch; up to 5 staff; up to 150 items |
| Growth | ৳999/mo | Starter plus inventory, CRM, staff management and advanced sales analytics; 1–2 branches; up to 20 staff; up to 750 items |
| Professional | ৳1,999/mo | Growth plus multi-branch options, advanced business reports and additional management features; up to 10 branches; unlimited staff |
| Enterprise | Custom | Custom integrations, enterprise management, dedicated support and custom business modules |

These are code defaults only. Production entitlements, plan activation, feature gates and billing must be checked against the production build before a public price card is finalized.

## 2. Proposed commercial pricing — not approved

The following rates are proposals for founder review only. They must not be displayed publicly or written into code until approved.

| Tier | Proposed monthly rate | Proposed annual rate | Intended customer |
| :--- | ---: | ---: | --- |
| Starter | ৳990 | ৳9,900 | Single-counter small restaurant or cafe |
| Growth | ৳1,990 | ৳19,900 | Growing restaurant or small group |
| Professional | ৳3,990 | ৳39,900 | Multi-outlet operator |
| Enterprise | Custom | Custom | Chains and custom rollouts |

The proposed annual rates are illustrative and should be recalculated against the approved billing policy before publication.

## 3. Trial and onboarding policy — verify before public promise

- Repository defaults specify a 14-day trial. Confirm the production setting and actual trial activation path before advertising a 14-day trial.
- A setup/onboarding fee of ৳2,500 was previously proposed, with a possible annual-prepay waiver. This is not approved.
- A founding-partner offer for the first 10 pilot outlets at current code-default Starter/Growth rates was previously proposed. It is not approved until eligibility, dates, payment terms and operational process are confirmed.
- Do not advertise automatic card billing or automatic bKash/Nagad merchant verification. Payment records for non-cash methods are manual until a verified merchant integration is implemented.

## 4. Pricing approval checklist

Before public launch, founder approval is required for:
- [ ] Which plans are publicly available at launch (including whether Free is offered).
- [ ] Exact monthly and annual prices.
- [ ] Plan entitlements, branch/staff/item limits and feature gates.
- [ ] Trial duration, eligibility and conversion flow.
- [ ] Setup fee, discounts, pilot offer and referral credits.
- [ ] Accepted payment methods and the manual verification process.
- [ ] Refund, cancellation, renewal and suspension policy.
- [ ] Public pricing page copy and customer-facing terms.

## 5. Pricing safety rules

1. Never describe proposed rates as live prices.
2. Never change `src/services/platformDefaults.ts` or production platform settings without explicit founder approval.
3. Never promise a plan feature until its production feature gate and workflow have been verified.
4. Keep manual payment recording distinct from automated merchant payment verification.
5. Save the founder's approved price/entitlement matrix and effective date before publishing a pricing page.
