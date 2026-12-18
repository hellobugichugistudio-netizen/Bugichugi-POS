import React, { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  ChevronDown,
  ChevronUp,
  WifiOff,
  ShieldCheck,
  Database,
  Layers,
} from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
// Keep interactive showcase code out of the initial landing-page entry chunk.
// The hero fallback reserves the visual area while the showcase chunk loads.
const HeroProductPreview = lazy(() =>
  import('../../components/public/ProductShowcase').then((module) => ({
    default: module.HeroProductPreview,
  })),
);
const ProductShowcase = lazy(() =>
  import('../../components/public/ProductShowcase').then((module) => ({
    default: module.ProductShowcase,
  })),
);
import {
  AI_CAPABILITY_MODULES,
  BUSINESS_CHALLENGES,
  COMMERCIAL_PREVIEW_PLANS,
  CORE_BENEFITS,
  FAQ_ITEMS,
  INDUSTRY_SOLUTIONS,
} from '../../data/publicSiteData';

const HOME_JSON_LD = {
  '@context': 'https://schema.org',
  '@type': 'SoftwareApplication',
  name: 'BUGICHUGI POS',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  description:
    'Offline-first Restaurant POS and business management platform by BUGICHUGI DIGITAL, with additional industry modules on the roadmap.',
  publisher: {
    '@type': 'Organization',
    name: 'BUGICHUGI DIGITAL (Bugichugi Studio)',
  },
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'BDT',
  },
};

export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const featuredFaqs = FAQ_ITEMS.slice(0, 6);

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="BUGICHUGI POS — Offline-First Business POS & Management Platform"
        description="Business Never Stops. One Platform. Every Business. Offline-first Restaurant POS with recipe inventory and Kitchen Display workflows by BUGICHUGI DIGITAL. Additional industry modules are on the roadmap."
        path="/"
        jsonLd={HOME_JSON_LD}
      />

      <PublicNavbar />

      <main>
        {/* 1. Hero Section */}
        <section className="pt-16 pb-20 sm:pt-24 sm:pb-28 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <div className="lg:col-span-6 min-w-0 space-y-6">
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#A78BFA]">
                  BUGICHUGI DIGITAL PRESENTS
                </p>
                <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  AI-Powered Solutions. Smarter Technology.
                </p>
              </div>

              <h1 className="font-display font-bold tracking-tight text-neutral-950 dark:text-white leading-[1.06] text-[clamp(2.35rem,4.5vw,3.85rem)] [text-wrap:balance]">
                Business Never Stops.
                <span className="block text-neutral-500 dark:text-neutral-400 font-semibold mt-1 text-[clamp(1.5rem,2.6vw,2.25rem)]">
                  One Platform. Every Business.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-xl">
                An offline-first business POS and operational management platform designed to unify billing, recipe-level inventory, kitchen workflows, customer ledgers, and upcoming AI intelligence—beginning with live Restaurant POS.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/auth/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap"
                >
                  Start Free
                  <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/features"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors whitespace-nowrap"
                >
                  Explore Features
                </Link>
              </div>

              <div className="pt-5 border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-neutral-600 dark:text-neutral-400">
                <div>Works offline via IndexedDB</div>
                <div>Restaurant POS current focus</div>
                <div>BDT (৳) minor-unit ledger</div>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <Suspense
                fallback={
                  <div
                    aria-hidden="true"
                    className="min-h-[360px] rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-[#111113]"
                  />
                }
              >
                <HeroProductPreview />
              </Suspense>
            </div>
          </div>
        </section>

        {/* 2. The Business Challenge Section */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                The Business Challenge
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                Running a Business Shouldn&apos;t Be Complicated.
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Operators should not lose sales when broadband drops or rebuild numbers across disconnected apps every night.
              </p>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-px bg-neutral-200 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
              {BUSINESS_CHALLENGES.map((item) => (
                <div key={item.number} className="p-6 bg-white dark:bg-[#09090B] space-y-4 flex flex-col justify-between">
                  <div className="space-y-3">
                    <div className="font-mono text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA]">{item.number}</div>
                    <h3 className="font-display text-base font-bold text-neutral-950 dark:text-white">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{item.problem}</p>
                  </div>
                  <p className="text-xs text-neutral-800 dark:text-neutral-200 pt-3 border-t border-neutral-200 dark:border-neutral-800 leading-relaxed">
                    {item.resolution}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 3. Core Value & Benefits Section */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Core Capabilities
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  Everything Your Business Needs. One Platform.
                </h2>
              </div>
              <Link
                to="/features"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA] whitespace-nowrap"
              >
                Inspect All Features
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {CORE_BENEFITS.map((benefit) => (
                <div
                  key={benefit.code}
                  className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-3"
                >
                  <div className="font-mono text-xs text-neutral-500">{benefit.code}</div>
                  <h3 className="font-display text-lg font-bold text-neutral-950 dark:text-white">{benefit.title}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{benefit.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 4. Offline-First Advantage */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-950 text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12 items-start">
            <div className="lg:col-span-6 space-y-5">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#A78BFA]">
                Primary Operational Advantage
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                Your Business Doesn&apos;t Stop When the Internet Does.
              </h2>
              <p className="text-sm sm:text-base text-neutral-300 leading-relaxed">
                Menus, categories, tables, and tax settings stay cached inside browser IndexedDB storage. During network drops, counter staff continue taking orders and recording manual counter tenders locally—while pending sync markers keep status completely transparent.
              </p>
              <div className="pt-2">
                <Link
                  to="/walkthrough"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-white text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors"
                >
                  Test Offline Simulation
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            <div className="lg:col-span-6 grid sm:grid-cols-2 gap-4">
              {[
                {
                  step: '01 · Offline Cache',
                  title: 'Local IndexedDB Persistence',
                  desc: 'Catalog items, table layouts, and tenant rates remain readable offline without page reload data loss.',
                },
                {
                  step: '02 · Counter Continuity',
                  title: 'UUID Idempotent Orders',
                  desc: 'Each offline order generates a unique clientUuid so replaying queues never creates duplicate bills or deductions.',
                },
                {
                  step: '03 · Honest Boundaries',
                  title: 'Transparent Sync Status',
                  desc: 'Cloud settlement verification and cross-terminal sync wait cleanly until Firestore connectivity returns.',
                },
                {
                  step: '04 · Atomic Replay',
                  title: 'Verified Reconciliation',
                  desc: 'Offline snapshots are validated server-side against active catalog versions when connectivity resumes.',
                },
              ].map((card) => (
                <div key={card.step} className="p-5 rounded-lg border border-neutral-800 bg-neutral-900/70 space-y-2">
                  <div className="font-mono text-xs text-[#A78BFA]">{card.step}</div>
                  <h3 className="font-display font-semibold text-base text-white">{card.title}</h3>
                  <p className="text-xs text-neutral-400 leading-relaxed">{card.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 5. AI-Powered Business Intelligence */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  AI Intelligence Roadmap · Coming Soon
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  Don&apos;t Just Manage Your Business. Understand It.
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Our historical recipe-costing foundation is active in production today so future AI assistants evaluate real operational ledgers—never fabricated estimates.
                </p>
              </div>
              <Link
                to="/ai-intelligence"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA] whitespace-nowrap"
              >
                Explore AI Architecture
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {AI_CAPABILITY_MODULES.map((ai) => (
                <div
                  key={ai.id}
                  className="p-5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-[#111113] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-neutral-500">{ai.layer.split(' — ')[0]}</span>
                      <span className="font-mono font-semibold text-[#6D28D9] dark:text-[#A78BFA]">{ai.status}</span>
                    </div>
                    <h3 className="font-display font-bold text-base text-neutral-950 dark:text-white">{ai.title}</h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">{ai.summary}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 6. Industry Solutions (Asymmetric Grid honoring Current Focus vs Expansion Roadmap) */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Multi-Industry Architecture
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  Built for Businesses of Every Kind.
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Restaurant &amp; Food Business is live today. Additional verticals extend the same tenant-isolated SaaS foundation on a transparent expansion schedule.
                </p>
              </div>
              <Link
                to="/solutions"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA] whitespace-nowrap"
              >
                View All Solutions
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid lg:grid-cols-12 gap-5">
              {INDUSTRY_SOLUTIONS.map((ind, idx) => {
                const isLive = ind.status === 'Current Focus';
                return (
                  <div
                    key={ind.slug}
                    className={`p-6 rounded-lg border flex flex-col justify-between gap-5 ${
                      idx === 0
                        ? 'lg:col-span-6 border-neutral-950 dark:border-neutral-600 bg-white dark:bg-[#111113]'
                        : idx === 1
                          ? 'lg:col-span-6 border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113]'
                          : 'lg:col-span-4 border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-3 text-xs">
                        <span className="font-mono text-neutral-500">{ind.index}</span>
                        <span
                          className={`font-mono font-semibold ${
                            isLive
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-neutral-500 dark:text-neutral-400'
                          }`}
                        >
                          {ind.status}
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-neutral-950 dark:text-white">{ind.name}</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{ind.description}</p>
                    </div>

                    <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                      {ind.capabilities.slice(0, isLive ? 4 : 3).map((cap) => (
                        <span key={cap} className="inline-flex items-center gap-1.5">
                          <Check className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0" />
                          {cap}
                        </span>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 7. Product Experience Section */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Product Experience
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  Powerful Tools. Simple Experience.
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400">
                  Switch across active workspace views built around clean hierarchy, tabular BDT numbers, and fast counter ergonomics.
                </p>
              </div>
              <Link
                to="/demo"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA] whitespace-nowrap"
              >
                Open Product Demo
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="min-h-[420px] rounded-lg border border-neutral-200 bg-neutral-50 dark:border-neutral-800 dark:bg-[#111113]"
                />
              }
            >
              <ProductShowcase />
            </Suspense>
          </div>
        </section>

        {/* 8. How It Works */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Getting Started
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                  Get Started in Three Simple Steps.
                </h2>
              </div>
              <Link
                to="/auth/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap self-start md:self-auto"
              >
                Start Free Today
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid md:grid-cols-3 gap-6">
              {[
                {
                  step: '01',
                  title: 'Create Your Account',
                  desc: 'Sign in securely with Google Authentication to initialize an isolated cloud tenant workspace.',
                },
                {
                  step: '02',
                  title: 'Set Up Your Business',
                  desc: 'Add your restaurant menu items, variations, recipes, tables, and BDT VAT settings.',
                },
                {
                  step: '03',
                  title: 'Start Selling & Growing',
                  desc: 'Run dine-in and takeaway billing online or offline while syncing inventory and revenue cleanly.',
                },
              ].map((item) => (
                <div key={item.step} className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-3">
                  <div className="font-mono text-sm font-bold text-[#6D28D9] dark:text-[#A78BFA]">Step {item.step}</div>
                  <h3 className="font-display text-xl font-bold text-neutral-950 dark:text-white">{item.title}</h3>
                  <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{item.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 9. Pricing Preview (Commercial Preview — Honest non-checkout notice) */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Transparent Pricing · Commercial Preview
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  Why Pay More to Manage Your Business?
                </h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Proposed launch tiers designed for growing businesses in Bangladesh. Self-serve online billing checkout is not yet enabled—new accounts start inside a 14-day trial workspace.
                </p>
              </div>
              <Link
                to="/pricing"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA] whitespace-nowrap"
              >
                View All Plans &amp; Matrix
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-5">
              {COMMERCIAL_PREVIEW_PLANS.map((plan) => (
                <div
                  key={plan.id}
                  className={`p-6 rounded-lg border flex flex-col justify-between gap-6 ${
                    plan.highlighted
                      ? 'border-neutral-950 dark:border-white bg-[#FAFAFA] dark:bg-[#111113]'
                      : 'border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#09090B]'
                  }`}
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="font-display font-bold text-lg text-neutral-950 dark:text-white">{plan.name}</h3>
                      <span className="text-[11px] font-mono text-[#6D28D9] dark:text-[#A78BFA] font-semibold">
                        {plan.statusLabel}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400">{plan.targetAudience}</p>
                    <div>
                      <div className="font-display text-2xl font-bold font-mono tabular-nums text-neutral-950 dark:text-white">
                        {plan.monthlyPriceLabel}
                      </div>
                      <div className="text-xs text-neutral-500 mt-0.5">{plan.monthlySubLabel}</div>
                    </div>
                    <ul className="space-y-2 text-xs text-neutral-700 dark:text-neutral-300 pt-2 border-t border-neutral-200 dark:border-neutral-800">
                      {plan.features.slice(0, 4).map((feat) => (
                        <li key={feat} className="flex items-start gap-2">
                          <Check className="w-3.5 h-3.5 text-[#6D28D9] dark:text-[#A78BFA] shrink-0 mt-0.5" />
                          <span>{feat}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <Link
                    to="/pricing"
                    className={`w-full text-center px-4 py-2.5 rounded-md text-xs font-semibold transition-colors ${
                      plan.highlighted
                        ? 'bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950'
                        : 'border border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-white hover:border-neutral-950 dark:hover:border-white'
                    }`}
                  >
                    Compare Plan Details
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* 10. Trust & Reliability Section */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                Architecture &amp; Governance
              </p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">
                Built with Reliability in Mind.
              </h2>
              <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Every workflow in BUGICHUGI POS prioritizes verified accounting math, explicit state handling, and tenant data boundaries.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {[
                {
                  icon: WifiOff,
                  title: 'IndexedDB Offline Architecture',
                  desc: 'Durable local storage keeps counter operations moving when internet access becomes intermittent.',
                },
                {
                  icon: ShieldCheck,
                  title: 'Firestore Rule Isolation',
                  desc: 'Tenant-scoped queries and role verification enforced at database rules alongside Google Authentication.',
                },
                {
                  icon: Database,
                  title: 'Atomic Stock & Ledger Integrity',
                  desc: 'Order creation, historical cost snapshots, and stock deductions commit deterministically without duplicates.',
                },
                {
                  icon: Layers,
                  title: 'Built by BUGICHUGI DIGITAL',
                  desc: 'Designed for Bangladeshi operational realities with clear separation between live features and future modules.',
                },
              ].map((item) => {
                const IconComp = item.icon;
                return (
                  <div key={item.title} className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-3">
                    <IconComp className="w-5 h-5 text-[#6D28D9] dark:text-[#A78BFA]" />
                    <h3 className="font-display font-bold text-base text-neutral-950 dark:text-white">{item.title}</h3>
                    <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{item.desc}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 11. FAQ Preview Section */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-12">
            <div className="lg:col-span-4 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                FAQ
              </p>
              <h2 className="font-display text-3xl font-bold tracking-tight">Answers Without Guesswork.</h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Straightforward explanations of what is live today, how offline queuing protects orders, and what remains on our expansion roadmap.
              </p>
              <Link
                to="/faq"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA]"
              >
                Read All {FAQ_ITEMS.length} Questions
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="lg:col-span-8 divide-y divide-neutral-200 dark:divide-neutral-800 border-y border-neutral-200 dark:border-neutral-800">
              {featuredFaqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q} className="py-5">
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-4 text-left font-display font-semibold text-sm sm:text-base text-neutral-950 dark:text-white"
                    >
                      <span>{faq.q}</span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 shrink-0 text-neutral-500" />
                      ) : (
                        <ChevronDown className="w-4 h-4 shrink-0 text-neutral-500" />
                      )}
                    </button>
                    {isOpen && (
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-3 leading-relaxed pr-8">{faq.a}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* 12. Final CTA Section */}
        <section className="py-20 sm:py-28 bg-neutral-950 text-white">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#A78BFA]">
              Ready When You Are
            </p>
            <h2 className="font-display text-3xl sm:text-5xl font-bold tracking-tight [text-wrap:balance]">
              Your Business Deserves a Smarter Way to Grow.
            </h2>
            <p className="text-sm sm:text-base text-neutral-300 max-w-2xl mx-auto leading-relaxed">
              Launch a 14-day free trial Restaurant POS workspace today or schedule a guided product walkthrough with the BUGICHUGI DIGITAL team.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/auth/register"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-white text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors whitespace-nowrap"
              >
                Start Free
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/demo"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-neutral-700 text-white text-sm font-semibold hover:border-white transition-colors whitespace-nowrap"
              >
                Book a Demo
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
