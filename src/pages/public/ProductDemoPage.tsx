import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, WifiOff, CheckCircle2 } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { BookDemoContactForm } from '../../components/public/BookDemoContactForm';

export function ProductDemoPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Product Demo — BUGICHUGI POS | Interactive Interface & Guided Walkthrough"
        description="Inspect every operational module inside BUGICHUGI POS, run the read-only offline queue preview, or book a guided onboarding walkthrough for your business."
        path="/demo"
      />

      <PublicNavbar />

      <main>
        {/* Header */}
        <section className="pt-16 pb-14 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              Product Walkthrough
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">
              Explore the Workspace and Supported POS Workflows.
            </h1>
            <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">
              Explore the flexible business workspace, review the capabilities currently available, or launch an illustrative POS workflow sample. The sample demonstrates one operational scenario and does not define the business types the platform can support.
            </p>
            <div className="flex flex-wrap gap-3 pt-1">
              <Link
                to="/walkthrough"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors"
              >
                Launch Interactive Sample Preview
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/auth/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
              >
                Start 14-Day Trial
              </Link>
            </div>
          </div>
        </section>

        <section className="py-16 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-3 gap-5">
            {[
              { title: 'Flexible Business Setup', detail: 'Create a workspace with your own business category and choose products, services, or both.' },
              { title: 'Universal Catalog', detail: 'Organize product and service entries with categories, prices, units, optional costs, and custom fields.' },
              { title: 'Team & Access', detail: 'Invite team members and manage role-based access within your workspace.' },
            ].map((item) => <article key={item.title} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] p-6 space-y-2">
              <h2 className="font-display text-lg font-bold">{item.title}</h2>
              <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">{item.detail}</p>
            </article>)}
          </div>
        </section>

        {/* Offline Sync Workflow Explanation + Book Demo Form */}
        <section id="book-demo" className="py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-5 space-y-6">
              <div className="space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Offline Continuity Proof
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-bold">
                  What Happens When Connectivity Drops?
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Unlike cloud-only web tools that freeze on an error screen, BUGICHUGI POS shifts cleanly to local IndexedDB persistence.
                </p>
              </div>

              <div className="space-y-3 text-xs sm:text-sm">
                {[
                  {
                    icon: WifiOff,
                    title: '1. Orders persist locally in IndexedDB',
                    desc: 'Eligible POS users can continue supported transaction workflows with cached data while offline.',
                  },
                  {
                    icon: CheckCircle2,
                    title: '2. Transaction ID & record validation',
                    desc: 'Each queued transaction carries a unique clientUuid and validation metadata.',
                  },
                  {
                    icon: CheckCircle2,
                    title: '3. Honest boundary disclosures',
                    desc: 'Cloud confirmation and cross-device updates resume when connectivity returns.',
                  },
                ].map((step) => {
                  const IconComp = step.icon;
                  return (
                    <div key={step.title} className="p-4 rounded-md border border-neutral-200 dark:border-neutral-800 space-y-1">
                      <div className="flex items-center gap-2 font-semibold text-neutral-950 dark:text-white">
                        <IconComp className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                        <span>{step.title}</span>
                      </div>
                      <p className="text-xs text-neutral-600 dark:text-neutral-400 pl-6 leading-relaxed">{step.desc}</p>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-7">
              <BookDemoContactForm />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
