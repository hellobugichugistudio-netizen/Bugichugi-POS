import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass, LifeBuoy } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';

export function NotFoundPage() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100 flex flex-col">
      <SeoHead
        title="Page Not Found (404) — BUGICHUGI POS"
        description="The requested BUGICHUGI POS page could not be found. Return to the homepage or explore platform features and support."
        robots="noindex, follow"
      />

      <PublicNavbar />

      <main className="flex-1 flex items-center py-20 sm:py-28">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 w-full">
          <div className="p-8 sm:p-12 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-[#111113] space-y-6">
            <div className="font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#6D28D9] dark:text-[#A78BFA]">
              Error 404 · Route Not Found
            </div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-neutral-950 dark:text-white [text-wrap:balance]">
              We couldn&apos;t find the page you were looking for.
            </h1>
            <p className="text-sm sm:text-base text-neutral-600 dark:text-neutral-400 leading-relaxed max-w-xl">
              The link may have moved or been mistyped. Continue back to BUGICHUGI POS home, explore active Restaurant POS capabilities, or reach BUGICHUGI DIGITAL support.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-neutral-950 dark:bg-white text-white dark:text-neutral-950 text-xs sm:text-sm font-semibold hover:bg-[#A78BFA] hover:text-neutral-950 dark:hover:bg-[#A78BFA] dark:hover:text-neutral-950 transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to Homepage
              </Link>
              <Link
                to="/features"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs sm:text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
              >
                <Compass className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                Explore Features
              </Link>
              <Link
                to="/support"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 text-xs sm:text-sm font-semibold hover:border-neutral-950 dark:hover:border-white transition-colors"
              >
                <LifeBuoy className="w-4 h-4 text-[#6D28D9] dark:text-[#A78BFA]" />
                Support &amp; FAQ
              </Link>
            </div>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
