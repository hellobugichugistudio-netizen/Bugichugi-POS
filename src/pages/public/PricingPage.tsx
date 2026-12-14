import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check, Info } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { COMMERCIAL_COMPARISON_ROWS, COMMERCIAL_PREVIEW_PLANS } from '../../data/publicSiteData';

export function PricingPage() {
  const [cycle, setCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY');

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Pricing (Commercial Preview) — BUGICHUGI POS | Transparent Plans in BDT"
        description="Preview proposed 2026 commercial pricing tiers for BUGICHUGI POS: Starter Free, Grow ৳499/month, Growth+ ৳999/month, and Enterprise Custom. Start with a 14-day trial workspace."
        path="/pricing"
      />

      <PublicNavbar />

      <main>
        {/* Header & Commercial Preview Notice */}
        <section className="pt-16 pb-14 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
              <div className="space-y-3 max-w-2xl">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Transparent Pricing · Commercial Preview
                </p>
                <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight [text-wrap:balance]">
                  Why Pay More to Manage Your Business?
                </h1>
                <p className="text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Clear monthly and proposed annual BDT plans designed to scale smoothly from a single counter to multi-branch operations.
                </p>
              </div>

              <div
                role="group"
                aria-label="Billing cycle preview toggle"
                className="inline-flex items-center p-1 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#FAFAFA] dark:bg-neutral-950 self-start"
              >
                <button
                  type="button"
                  onClick={() => setCycle('MONTHLY')}
                  className={`px-4 py-2 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                    cycle === 'MONTHLY'
                      ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                  }`}
                >
                  Monthly Preview
                </button>
                <button
                  type="button"
                  onClick={() => setCycle('YEARLY')}
                  className={`px-4 py-2 rounded text-xs font-semibold transition-colors whitespace-nowrap ${
                    cycle === 'YEARLY'
                      ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-950 dark:hover:text-white'
                  }`}
                >
                  Proposed Annual
                </button>
              </div>
            </div>

            <div className="p-4 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#FAFAFA] dark:bg-neutral-950 flex items-start gap-3 text-xs sm:text-sm text-neutral-700 dark:text-neutral-300">
              <Info className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
              <div>
                <strong className="text-neutral-950 dark:text-white">Commercial Preview (Pending Billing Activation):</strong>{' '}
                The Starter (Free), Grow (৳499/mo · proposed ৳3,990/yr), Growth+ (৳999/mo · proposed ৳7,990/yr), and Enterprise tiers below are proposed commercial packages for discussion only. They do not change your workspace plan or activate a charge. Self-serve online payment checkout remains disabled until pricing, entitlements, and billing approvals are complete. New businesses can begin with a 14-day trial workspace.
              </div>
            </div>
          </div>
        </section>

        {/* Pricing Cards */}
        <section className="py-16 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-14">
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
              {COMMERCIAL_PREVIEW_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`p-6 rounded-lg border flex flex-col justify-between gap-6 ${
                    plan.highlighted
                      ? 'border-2 border-neutral-950 dark:border-white bg-white dark:bg-[#111113]'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113]'
                  }`}
                >
                  <div className="space-y-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="font-display font-bold text-xl text-neutral-950 dark:text-white">{plan.name}</h2>
                        <span className="text-[11px] font-mono font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                          {plan.statusLabel}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 mt-1">{plan.targetAudience}</p>
                    </div>

                    <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
                      <div className="font-display text-3xl font-bold font-mono tabular-nums text-neutral-950 dark:text-white">
                        {cycle === 'MONTHLY' ? plan.monthlyPriceLabel : plan.annualPriceLabel}
                      </div>
                      <div className="text-xs text-neutral-500 mt-1">
                        {cycle === 'MONTHLY' ? plan.monthlySubLabel : plan.annualNote}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs border-y border-neutral-200 dark:border-neutral-800 py-3">
                      <div className="flex justify-between gap-2">
                        <span className="text-neutral-500">Branches</span>
                        <span className="font-semibold font-mono">{plan.branchesLimit}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-neutral-500">Team Size</span>
                        <span className="font-semibold font-mono">{plan.staffLimit}</span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-neutral-500">Support</span>
                        <span className="font-semibold text-right">{plan.supportLevel}</span>
                      </div>
                    </div>

                    <ul className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300">
                      {plan.features.map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to={plan.ctaTo}
                    className={`w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md text-xs font-semibold transition-colors ${
                      plan.highlighted
                        ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950'
                        : 'border border-neutral-300 dark:border-neutral-700 text-neutral-950 dark:text-white hover:border-neutral-950 dark:hover:border-white'
                    }`}
                  >
                    <span>{plan.ctaLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              ))}
            </div>

            {/* Detailed Entitlement Comparison Matrix */}
            <div className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-bold text-neutral-950 dark:text-white">
                  Plan Limits &amp; Capabilities Comparison
                </h2>
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  Proposed limits for discussion. AI capabilities and future industry modules are not included or available yet.
                </p>
              </div>

              <div className="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113]">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
                    <tr>
                      <th className="py-3.5 px-4 font-semibold text-neutral-700 dark:text-neutral-300">Capability</th>
                      {COMMERCIAL_PREVIEW_PLANS.map((p) => (
                        <th key={p.id} className="py-3.5 px-4 font-bold text-neutral-950 dark:text-white">
                          {p.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {COMMERCIAL_COMPARISON_ROWS.map((row) => (
                      <tr key={row.capability}>
                        <td className="py-3.5 px-4 font-medium text-neutral-950 dark:text-white">{row.capability}</td>
                        {COMMERCIAL_PREVIEW_PLANS.map((p) => (
                          <td key={p.id} className="py-3.5 px-4 text-neutral-600 dark:text-neutral-400 font-mono text-xs">
                            {row.values[p.id]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Guidance */}
        <section className="py-16">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-1.5">
              <h3 className="font-display text-xl font-bold">Need a tailored multi-branch quote?</h3>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                Talk to BUGICHUGI DIGITAL about franchise rollouts, branch onboarding, or custom training.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link
                to="/demo#book-demo"
                className="px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors"
              >
                Request Custom Consultation
              </Link>
              <Link
                to="/faq"
                className="px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
              >
                Read Billing FAQs
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
