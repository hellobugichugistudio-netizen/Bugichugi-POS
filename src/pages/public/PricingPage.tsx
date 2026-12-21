import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';

export function PricingPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="Start a Free Trial — BUGICHUGI POS"
        description="Explore BUGICHUGI POS with a 14-day trial workspace. Final subscription plans and billing options will be published after confirmation."
        path="/pricing"
      />
      <PublicNavbar />
      <main>
        <section className="pt-20 pb-20 sm:pt-28 sm:pb-28">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 text-center space-y-7">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#A78BFA]">Simple, transparent access</p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight">Explore Before You Commit.</h1>
            <p className="mx-auto max-w-2xl text-base sm:text-lg leading-relaxed text-neutral-600 dark:text-neutral-400">Start with a 14-day trial workspace and explore the tools available for your business. We’ll publish subscription plans and prices when they are finalized and billing is ready.</p>
            <div className="mx-auto max-w-xl rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950 p-6 sm:p-8 text-left space-y-5">
              <div className="flex items-center justify-between gap-4">
                <div><div className="text-sm font-semibold">14-Day Trial Workspace</div><div className="mt-1 text-xs text-neutral-500">Current signup option</div></div>
                <div className="font-display text-3xl font-bold">Trial</div>
              </div>
              <div className="space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
                {['Create your business workspace with Google Sign-In','Set up your business profile and product/service catalog','Invite team members with role-based access','Explore the modules enabled for your workspace'].map((item) => <div key={item} className="flex items-start gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" /><span>{item}</span></div>)}
              </div>
              <p className="border-t border-neutral-200 dark:border-neutral-800 pt-4 text-xs leading-relaxed text-neutral-500">No paid subscription price is being advertised here. Online self-serve billing is not currently activated. Any future plans, limits, and prices will be announced after final approval.</p>
              <Link to="/auth/register" className="inline-flex w-full items-center justify-center gap-2 rounded-md bg-neutral-950 dark:bg-white px-5 py-3 text-sm font-semibold text-white dark:text-neutral-950 hover:bg-[#A78BFA] hover:text-neutral-950 transition-colors">Start Your Trial <ArrowRight className="h-4 w-4" /></Link>
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
