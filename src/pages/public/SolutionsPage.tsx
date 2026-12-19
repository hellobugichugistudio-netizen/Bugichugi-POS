import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';

const businessTypes = [
  { name: 'Retail & Grocery', detail: 'Product, stock and counter workflows are part of the platform direction; a complete retail-specific module is not yet generally available.' },
  { name: 'Restaurant & Food', detail: 'The product includes restaurant-oriented POS workflows. Confirm exact operational requirements and availability before onboarding.' },
  { name: 'Wholesale & Distribution', detail: 'Bulk pricing, receivables and warehouse workflows are planned areas of development, not live product promises.' },
  { name: 'Service Businesses', detail: 'Service catalog foundations are being developed; scheduling and industry-specific service operations are not yet represented as complete.' },
];
export function SolutionsPage() {
  return <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
    <SeoHead title="Flexible Business Solutions — BUGICHUGI POS" description="Explore the business types BUGICHUGI POS is being designed to support. Current availability varies by workflow; industry-specific modules are being developed progressively." path="/solutions" />
    <PublicNavbar />
    <main>
      <section className="pt-16 pb-16 sm:pt-20 sm:pb-20 border-b border-neutral-200 dark:border-neutral-800"><div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">BUSINESS SOLUTIONS</p>
        <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">One Flexible Foundation. Different Ways to Do Business.</h1>
        <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">BUGICHUGI POS is being developed as a flexible business platform. The underlying setup and catalog foundations are expanding, but not every industry workflow is fully integrated or available today.</p>
      </div></section>
      <section className="py-16 sm:py-20 bg-[#FAFAFA] dark:bg-neutral-950"><div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 gap-6">
        {businessTypes.map((item,index) => <article key={item.name} className="p-7 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-4"><div className="flex items-center justify-between gap-3"><span className="font-mono text-xs text-neutral-500">0{index+1}</span><span className="text-[11px] font-semibold uppercase tracking-wider text-[#6D28D9] dark:text-[#A78BFA]">Availability varies</span></div><h2 className="font-display text-2xl font-bold">{item.name}</h2><p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{item.detail}</p></article>)}
      </div></section>
      <section className="py-16"><div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-4"><h2 className="font-display text-2xl sm:text-3xl font-bold">Not sure whether your workflow is supported?</h2><p className="text-sm text-neutral-600 dark:text-neutral-400">Tell us how your business operates. We will clarify what is available now and what is still in development before you commit.</p><div className="flex flex-wrap justify-center gap-3"><Link to="/demo#book-demo" className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-sm font-semibold">Discuss Your Requirements <ArrowRight className="w-4 h-4"/></Link><Link to="/features" className="inline-flex items-center px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-sm font-semibold">View Features</Link></div></div></section>
    </main><PublicFooter />
  </div>;
}
