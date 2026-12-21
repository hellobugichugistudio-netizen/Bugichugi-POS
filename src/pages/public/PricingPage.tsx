import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';

export function PricingPage() {
  return <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
    <SeoHead title="Simple, Free-to-Start Pricing — BUGICHUGI POS" description="Start with BUGICHUGI POS for free. Upgrade only when you need more. Pricing and paid plan details will be published when commercial packages are finalized." path="/pricing" />
    <PublicNavbar />
    <main>
      <section className="pt-20 pb-24 sm:pt-28 sm:pb-32 border-b border-neutral-200 dark:border-neutral-800"><div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#A78BFA]">FREE TO GET STARTED</p>
        <h1 className="font-display text-4xl sm:text-6xl font-bold tracking-tight [text-wrap:balance]">Why Pay More to Manage Your Business?</h1>
        <p className="text-lg sm:text-xl text-neutral-600 dark:text-neutral-400">Start Free. Upgrade Only When You Need More.</p>
        <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-2xl mx-auto">Create a workspace and explore the capabilities currently available. We will communicate any paid plan, price or usage limit clearly before it applies to your account.</p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2"><Link to="/auth/register" className="inline-flex items-center gap-2 px-6 py-3 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors">Get Started Free <ArrowRight className="w-4 h-4"/></Link><Link to="/demo#book-demo" className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-semibold">Talk to Our Team</Link></div>
      </div></section>
      <section className="py-16 sm:py-20 bg-[#FAFAFA] dark:bg-neutral-950"><div className="max-w-5xl mx-auto px-4 sm:px-6 grid md:grid-cols-3 gap-6">
        {[['Start with confidence','Create your workspace and explore the product without choosing a paid package upfront.'],['Know what is included','Feature availability and any applicable limits will be shown clearly—no assumed entitlements.'],['Upgrade when it makes sense','Paid packages will be introduced with transparent pricing and plan details when ready.']].map(([title,desc]) => <div key={title} className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-3"><h2 className="font-display text-lg font-bold">{title}</h2><p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{desc}</p></div>)}
      </div></section>
      <section className="py-16"><div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-4"><h2 className="font-display text-2xl font-bold">Have a business requirement to discuss?</h2><p className="text-sm text-neutral-600 dark:text-neutral-400">Contact the BUGICHUGI DIGITAL team to discuss supported workflows and product availability.</p><Link to="/demo#book-demo" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold">Request a Consultation <ArrowRight className="w-4 h-4"/></Link></div></section>
    </main><PublicFooter />
  </div>;
}
