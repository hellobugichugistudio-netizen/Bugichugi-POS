import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { AI_CAPABILITY_MODULES } from '../../data/publicSiteData';

const LAYERS = [
  {
    layerKey: 'Layer 01 — AI Assistant',
    title: 'Conversational Operational Clarity',
    subtitle: 'Coming Soon · Grounded in tenant-isolated ledger records',
    description:
      'Ask structured operational questions about shift totals, popular dishes, or cost ratios without writing spreadsheet formulas.',
  },
  {
    layerKey: 'Layer 02 — AI Intelligence',
    title: 'Analytical Insights Over Verified Cost Data',
    subtitle: 'Coming Soon · Built on Phase 01.1 Historical Cost Snapshots',
    description:
      'Surface slow-moving stock, margin drift when ingredient purchase prices climb, and repeat guest visit patterns.',
  },
  {
    layerKey: 'Layer 03 — AI Automation',
    title: 'Forecasting & Reorder Proposals Under Human Approval',
    subtitle: 'Roadmap · Drafted recommendations only',
    description:
      'Generate demand projections and supplier restock drafts that store managers review and approve before placing orders.',
  },
];

export function AiIntelligencePage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="AI Intelligence Roadmap — BUGICHUGI POS | BUGICHUGI DIGITAL"
        description="Meet the three-layer AI Intelligence roadmap behind BUGICHUGI POS: AI Assistant, AI Intelligence, and AI Automation built atop deterministic historical recipe costing."
        path="/ai-intelligence"
      />

      <PublicNavbar />

      <main>
        <section className="pt-16 pb-16 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              BUGICHUGI DIGITAL · Roadmap Preview
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">
              Meet the Intelligence Behind Your Business.
            </h1>
            <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
              Most POS tools bolt generic chatbots on top of unreliable numbers. BUGICHUGI POS takes the opposite engineering path: we built deterministic historical recipe costing first, and are layering verified AI intelligence on top.
            </p>
            <div className="p-4 rounded-md border border-neutral-300 dark:border-neutral-700 bg-[#FAFAFA] dark:bg-neutral-950 max-w-2xl text-xs sm:text-sm text-neutral-700 dark:text-neutral-300">
              <strong className="text-neutral-950 dark:text-white">Honest Release Notice:</strong> Conversational AI, predictive stock forecasts, and automated business digests are currently marked <strong>Coming Soon / Roadmap</strong>. Live POS operations today already capture verified historical recipe cost snapshots for future AI analysis.
            </div>
          </div>
        </section>

        {/* Foundation Active Today */}
        <section className="py-12 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-2 max-w-2xl">
              <div className="inline-flex items-center gap-2 text-xs font-mono text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                Live Financial Foundation Active Today
              </div>
              <h2 className="font-display text-2xl font-bold">
                Historical Recipe Cost Snapshots at Every Order
              </h2>
              <p className="text-xs sm:text-sm text-neutral-300 leading-relaxed">
                Each sold item preserves its ingredient unit conversions, currency, recipe version, and completeness score cleanly inside Cloud Firestore—so future AI profit models never hallucinate margins from stale prices.
              </p>
            </div>
            <Link
              to="/features"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-white text-neutral-950 text-xs font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors whitespace-nowrap shrink-0 self-start md:self-auto"
            >
              Inspect Active POS Features
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </section>

        {/* Three Layers */}
        <section className="py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-16">
            {LAYERS.map((layer) => {
              const modules = AI_CAPABILITY_MODULES.filter((m) => m.layer === layer.layerKey);
              return (
                <div key={layer.layerKey} className="space-y-6">
                  <div className="max-w-2xl space-y-2 border-b border-neutral-200 dark:border-neutral-800 pb-5">
                    <div className="font-mono text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                      {layer.layerKey}
                    </div>
                    <h2 className="font-display text-2xl sm:text-3xl font-bold text-neutral-950 dark:text-white">
                      {layer.title}
                    </h2>
                    <p className="text-xs font-mono text-neutral-500">{layer.subtitle}</p>
                    <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed pt-1">
                      {layer.description}
                    </p>
                  </div>

                  <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
                    {modules.map((mod) => (
                      <div
                        key={mod.id}
                        className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-[#111113] flex flex-col justify-between gap-5"
                      >
                        <div className="space-y-2.5">
                          <div className="flex items-center justify-between text-xs font-mono">
                            <span className="text-neutral-500">Module Concept</span>
                            <span className="font-semibold text-[#6D28D9] dark:text-[#A78BFA]">{mod.status}</span>
                          </div>
                          <h3 className="font-display text-lg font-bold text-neutral-950 dark:text-white">{mod.title}</h3>
                          <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                            {mod.summary}
                          </p>
                        </div>

                        <div className="p-3.5 rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 space-y-1.5">
                          <div className="text-[11px] font-mono text-neutral-500">Illustrative Query (Non-Active Preview)</div>
                          <div className="text-xs text-neutral-800 dark:text-neutral-200">
                            &ldquo;{mod.examplePrompt}&rdquo;
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
