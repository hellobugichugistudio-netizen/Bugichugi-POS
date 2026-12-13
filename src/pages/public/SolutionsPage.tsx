import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { INDUSTRY_SOLUTIONS } from '../../data/publicSiteData';

export function SolutionsPage() {
  const [restaurantSolution, ...expansionSolutions] = INDUSTRY_SOLUTIONS;

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Industry Solutions — BUGICHUGI POS | Restaurant Current Focus & Multi-Industry Roadmap"
        description="Restaurant & Food Business is the current product focus for controlled onboarding. Retail & Grocery, Pharmacy, Wholesale & Distribution, and Service Businesses remain on the expansion roadmap."
        path="/solutions"
      />

      <PublicNavbar />

      <main>
        <section className="pt-16 pb-16 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              Industry Solutions
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">
              Restaurant POS Is Our Current Focus. Built to Expand Across Commerce.
            </h1>
            <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
              We ship complete, reliable vertical workflows one industry at a time instead of releasing half-finished templates. Restaurant &amp; Food Business is the current product focus for controlled onboarding. Retail, pharmacy, wholesale, and service workflows remain on the expansion roadmap.
            </p>
          </div>
        </section>

        {/* Current Focus Deep Dive */}
        <section className="py-16 sm:py-20 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6">
            <div className="p-8 sm:p-10 rounded-lg border-2 border-neutral-950 dark:border-white bg-white dark:bg-[#111113] grid lg:grid-cols-12 gap-8 items-start">
              <div className="lg:col-span-7 space-y-5">
                <div className="flex items-center gap-4 text-xs font-mono">
                  <span className="text-neutral-500">{restaurantSolution.index}</span>
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {restaurantSolution.status} · Current Product Focus
                  </span>
                </div>
                <h2 className="font-display text-3xl font-bold text-neutral-950 dark:text-white">
                  {restaurantSolution.name}
                </h2>
                <p className="text-base font-medium text-neutral-800 dark:text-neutral-200">
                  {restaurantSolution.headline}
                </p>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {restaurantSolution.description}
                </p>
                <div className="flex flex-wrap gap-3 pt-2">
                  <Link
                    to="/auth/register"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors"
                  >
                    Launch Restaurant Workspace
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    to="/walkthrough"
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
                  >
                    Explore Interactive Preview
                  </Link>
                </div>
              </div>

              <div className="lg:col-span-5 p-6 rounded-md border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
                  Restaurant Workflows in Current Scope
                </div>
                <ul className="space-y-2.5 text-sm text-neutral-800 dark:text-neutral-200">
                  {restaurantSolution.capabilities.map((cap) => (
                    <li key={cap} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                      <span>{cap}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* Expansion Roadmap */}
        <section className="py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                Multi-Industry Roadmap
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Planned Industry Modules Sharing One Core
              </h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400">
                These verticals are currently in product architecture and development—never misrepresented as live today.
              </p>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              {expansionSolutions.map((item) => (
                <div
                  key={item.slug}
                  className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] flex flex-col justify-between gap-5"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-xs font-mono">
                      <span className="text-neutral-500">{item.index}</span>
                      <span className="text-[#6D28D9] dark:text-[#A78BFA] font-semibold">{item.status}</span>
                    </div>
                    <h3 className="font-display text-xl font-bold text-neutral-950 dark:text-white">{item.name}</h3>
                    <p className="text-sm font-medium text-neutral-800 dark:text-neutral-200">{item.headline}</p>
                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {item.description}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
                    <div className="text-[11px] font-mono uppercase tracking-wider text-neutral-500">
                      Planned Capabilities
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-neutral-700 dark:text-neutral-300">
                      {item.capabilities.map((cap) => (
                        <div key={cap} className="flex items-center gap-1.5">
                          <span className="h-1 w-1 rounded-full bg-neutral-400 shrink-0" aria-hidden="true" />
                          <span>{cap}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h3 className="font-display font-bold text-base">Need early rollout consultation for Retail, Pharmacy, or Wholesale?</h3>
                <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 mt-1">
                  Share your store requirements with BUGICHUGI DIGITAL to register early interest.
                </p>
              </div>
              <Link
                to="/demo#book-demo"
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap shrink-0"
              >
                Register Expansion Interest
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
