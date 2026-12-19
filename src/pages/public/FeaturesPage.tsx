import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Check } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { ProductShowcase } from '../../components/public/ProductShowcase';
import { FEATURE_CATEGORIES } from '../../data/publicSiteData';

export function FeaturesPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Features — BUGICHUGI POS | Business POS & Management"
        description="Explore BUGICHUGI POS capabilities and check what is available now, supported for selected workflows, or still in development."
        path="/features"
      />

      <PublicNavbar />

      <main>
        {/* Header */}
        <section className="pt-16 pb-16 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              Platform Capabilities
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">
              Business Tools Designed to Work Better Together.
            </h1>
            <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
              Explore the capabilities represented in BUGICHUGI POS. Availability varies by workflow: some features are available now, some apply only to supported setups, and others remain in development.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/auth/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors"
              >
                Get Started Free
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/walkthrough"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
              >
                Open Interactive Preview
              </Link>
            </div>
          </div>
        </section>

        {/* Six Feature Categories A-F */}
        <section className="py-16 sm:py-20 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 gap-6">
            {FEATURE_CATEGORIES.map((category) => (
              <div
                key={category.code}
                className="p-6 sm:p-8 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-5"
              >
                <div className="flex items-start justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                  <div className="space-y-1">
                    <div className="font-mono text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA]">
                      Category {category.code}
                    </div>
                    <h2 className="font-display text-xl font-bold text-neutral-950 dark:text-white">
                      {category.title}
                    </h2>
                    <p className="text-[11px] font-semibold text-[#6D28D9] dark:text-[#A78BFA]">{category.availability}</p>
                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400">{category.subtitle}</p>
                  </div>
                </div>

                <ul className="space-y-2.5 text-sm text-neutral-700 dark:text-neutral-300">
                  {category.items.map((item) => (
                    <li key={item} className="flex items-start gap-2.5">
                      <Check className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        {/* Visual UI Showcase */}
        <section className="py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="max-w-2xl space-y-2">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                Interface Walkthrough
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
                Inspect Workspace Screens Directly
              </h2>
            </div>
            <ProductShowcase />
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
