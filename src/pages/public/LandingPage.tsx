import React, { useState } from 'react';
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

import {
  BUSINESS_CHALLENGES,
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
    'A flexible business management platform by BUGICHUGI DIGITAL for organizing business operations, products, services, and teams.',
  publisher: {
    '@type': 'Organization',
    name: 'BUGICHUGI DIGITAL (Bugichugi Studio)',
  },
};

export function LandingPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const featuredFaqs = FAQ_ITEMS.slice(0, 6);

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="BUGICHUGI POS — Business Management Platform"
        description="Manage your business from one flexible workspace. Organize business details, products, services, team access, customers, and operational records with BUGICHUGI POS."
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
                  Business Management · One Flexible Workspace
                </p>
              </div>

              <h1 className="font-display font-bold tracking-tight text-neutral-950 dark:text-white leading-[1.06] text-[clamp(2.35rem,4.5vw,3.85rem)] [text-wrap:balance]">
                Business Never Stops.
                <span className="block text-neutral-500 dark:text-neutral-400 font-semibold mt-1 text-[clamp(1.5rem,2.6vw,2.25rem)]">
                  One Platform. Every Business.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-neutral-600 dark:text-neutral-300 leading-relaxed max-w-xl">
                A flexible business management workspace to organize your business profile, products and services, team access, customer records, and day-to-day operations. Available workflows depend on the modules enabled for your workspace.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  to="/auth/register"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap"
                >
                  Start 14-Day Trial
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
                <div>For product and service businesses</div>
                <div>BDT (৳) minor-unit ledger</div>
              </div>
            </div>

            <div className="lg:col-span-6 min-w-0">
              <div className="w-full rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] shadow-sm overflow-hidden">
                <div className="flex items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 px-5 py-4">
                  <div><div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-violet-600 dark:text-violet-300">Workspace Preview</div><div className="mt-1 text-sm font-bold">Your Business</div></div>
                  <span className="rounded-full border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 text-[10px] text-neutral-500">Illustrative layout</span>
                </div>
                <div className="grid grid-cols-2 gap-3 p-4 sm:p-5">
                  {[
                    { label: 'Business Profile', value: 'Your details', detail: 'Name · Category · Currency' },
                    { label: 'Product & Service Catalog', value: 'One flexible catalog', detail: 'Products · Services · Both' },
                    { label: 'Team Workspace', value: 'Shared access', detail: 'Owners · Managers · Staff' },
                    { label: 'Business Records', value: 'Organized activity', detail: 'Customers · Suppliers · Operations' },
                  ].map((item) => <div key={item.label} className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 p-4 space-y-2">
                    <div className="text-[10px] font-medium text-neutral-500">{item.label}</div>
                    <div className="text-sm font-bold text-neutral-950 dark:text-white">{item.value}</div>
                    <div className="text-[10px] text-neutral-500">{item.detail}</div>
                  </div>)}
                </div>
                <div className="border-t border-neutral-200 dark:border-neutral-800 px-5 py-3 text-[10px] text-neutral-500">A flexible workspace concept · available tools depend on enabled modules</div>
              </div>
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
                Eligible POS workflows can use locally cached workspace data and queue supported transactions during connectivity interruptions. Sync status remains visible, and cloud confirmation resumes when the connection returns.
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
                  desc: 'Supported catalog and workspace settings remain readable offline without page reload data loss.',
                },
                {
                  step: '02 · Counter Continuity',
                  title: 'UUID Idempotent Orders',
                  desc: 'Each offline order generates a unique clientUuid so replaying queues never creates duplicate bills or deductions.',
                },
                {
                  step: '03 · Honest Boundaries',
                  title: 'Transparent Sync Status',
                  desc: 'Cloud settlement verification and cross-terminal sync wait cleanly until Cloudflare API connectivity returns.',
                },
                {
                  step: '04 · Atomic Replay',
                  title: 'Verified Reconciliation',
                  desc: 'Queued transaction snapshots are validated server-side against active catalog versions when connectivity resumes.',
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

        {/* Business Types & Flexible Workspaces */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-12">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6">
              <div className="max-w-2xl space-y-3">
                <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                  Multi-Industry Architecture
                </p>
                <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight [text-wrap:balance]">
                  One Flexible Workspace. Different Ways to Do Business.
                </h2>
                <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  Set up a workspace around your business category and choose whether you manage products, services, or both. Specialized workflows vary by business type and rollout stage.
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
                          className="font-mono font-semibold text-neutral-500 dark:text-neutral-400"
                        >
                          Business fit
                        </span>
                      </div>
                      <h3 className="font-display text-xl font-bold text-neutral-950 dark:text-white">{ind.name}</h3>
                      <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{ind.description}</p>
                    </div>

                    <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                      {ind.capabilities.slice(0, 3).map((cap) => (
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
                Start 14-Day Trial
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
                  desc: 'Add your business profile, choose products, services, or both, and organize your catalog.',
                },
                {
                  step: '03',
                  title: 'Start Selling & Growing',
                  desc: 'Invite your team and begin organizing your business in one workspace.',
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

        {/* 9. Start with a Trial */}
        <section className="py-20 sm:py-24 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row md:items-center justify-between gap-8">
            <div className="max-w-2xl space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">Get Started</p>
              <h2 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">Start with a 14-Day Trial.</h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">Explore the workspace before making a commitment. Pricing and paid billing options will be published when they are finalized and activated.</p>
            </div>
            <Link to="/auth/register" className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors whitespace-nowrap">
              Start Free Trial <ArrowRight className="w-4 h-4" />
            </Link>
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
                A Clear, Connected Workspace.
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
                  title: 'Tenant Isolation',
                  desc: 'Tenant-scoped access and server-side role verification alongside Google Sign-In.',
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
                Clear answers about business setup, supported tools, team access, and trial availability.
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
              Start a 14-day trial workspace for your business or schedule a guided product walkthrough with the BUGICHUGI DIGITAL team.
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
