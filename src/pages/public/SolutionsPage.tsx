import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BriefcaseBusiness, Package, Wrench, Users, Store } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';

const BUSINESS_TYPES = [
  { icon: Store, name: 'Retail & Trading', description: 'Organize products, categories, prices, suppliers, and customer records for shops and trading businesses.' },
  { icon: Wrench, name: 'Service Businesses', description: 'Set up service-based catalogs for studios, agencies, repair teams, consultants, and other service providers.' },
  { icon: Package, name: 'Product-Based Businesses', description: 'Maintain a structured catalog for physical or digital products, with optional cost and stock details.' },
  { icon: BriefcaseBusiness, name: 'Hybrid Businesses', description: 'Manage products and services together when your business offers both.' },
  { icon: Users, name: 'Growing Teams', description: 'Create a shared workspace and invite team members with role-based access.' },
];

export function SolutionsPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Business Solutions — BUGICHUGI POS | Flexible Business Management"
        description="A flexible business management workspace for product-based, service-based, retail, trading, and hybrid businesses. Set up your business profile, catalog, and team."
        path="/solutions"
      />
      <PublicNavbar />
      <main>
        <section className="pt-16 pb-16 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">Business Solutions</p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight max-w-3xl [text-wrap:balance]">One Flexible Workspace. Different Ways to Do Business.</h1>
            <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl leading-relaxed">BUGICHUGI POS is designed around your business profile—not a single industry template. Choose a custom business category and organize products, services, or both in one workspace.</p>
          </div>
        </section>
        <section className="py-16 sm:py-20 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid md:grid-cols-2 lg:grid-cols-3 gap-5">
            {BUSINESS_TYPES.map((item) => {
              const Icon = item.icon;
              return <article key={item.name} className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-4">
                <div className="h-10 w-10 rounded-lg bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300 flex items-center justify-center"><Icon className="h-5 w-5" /></div>
                <h2 className="font-display text-xl font-bold">{item.name}</h2>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">{item.description}</p>
              </article>;
            })}
          </div>
        </section>
        <section className="py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 grid lg:grid-cols-2 gap-10 items-center">
            <div className="space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">Flexible Setup</p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold">Configure the Workspace Around Your Business.</h2>
              <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-400">Add your business name and category, select whether you sell products, services, or both, and build a catalog with the details that matter to your operation.</p>
              <p className="text-xs leading-relaxed text-neutral-500">Some specialized workflows—such as restaurant tables, kitchen display, and recipe-based stock deduction—are industry-specific. Availability of additional workflows is confirmed during onboarding; this page does not imply every specialized module is active for every business type.</p>
              <Link to="/auth/register" className="inline-flex items-center gap-2 rounded-md bg-neutral-950 dark:bg-white px-5 py-2.5 text-sm font-semibold text-white dark:text-neutral-950 hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors">Create Your Workspace <ArrowRight className="h-4 w-4" /></Link>
            </div>
            <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 p-6 sm:p-8 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-neutral-500">One workspace</div>
              {['Business profile & custom category','Products, services, or hybrid catalog','Team invitations & role-based access','Customer and supplier records','Operational tools as enabled for your business'].map((line) => <div key={line} className="flex items-start gap-3 text-sm"><span className="mt-1 h-2 w-2 rounded-full bg-violet-500 shrink-0" /><span>{line}</span></div>)}
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
