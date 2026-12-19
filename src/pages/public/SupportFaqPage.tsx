import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronDown, ChevronUp, Mail, Search, BookOpen } from 'lucide-react';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { BookDemoContactForm } from '../../components/public/BookDemoContactForm';
import { FAQ_ITEMS } from '../../data/publicSiteData';
import { useAuth } from '../../context/AuthContext';

const HELP_TOPICS = [
  {
    code: 'GUIDE 01',
    title: 'Creating Your Business Workspace',
    summary: 'Sign in with Google, enter your Bangladesh business profile and VAT/service charge settings, and create your permanent free workspace.',
  },
  {
    code: 'GUIDE 02',
    title: 'Configuring Menus, Variations & Recipes',
    summary: 'Add dishes with base prices, size variations, and exact ingredient unit quantities so inventory deducts automatically per sale.',
  },
  {
    code: 'GUIDE 03',
    title: 'Managing Offline Interruptions Safely',
    summary: 'Monitor pending sync tickets inside Offline Sync (`/pos/sync`). Never clear browser site data before pending offline records finish syncing.',
  },
  {
    code: 'GUIDE 04',
    title: 'Inviting Cashiers, Managers & Kitchen Staff',
    summary: 'Add team emails in Staff Management and instruct staff to sign in with their invited Google accounts for role-verified access.',
  },
];

export function SupportFaqPage() {
  const { platformSettings } = useAuth();
  const [query, setQuery] = useState('');
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  const filteredFaqs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (item) => item.q.toLowerCase().includes(q) || item.a.toLowerCase().includes(q)
    );
  }, [query]);

  const faqJsonLd = useMemo(
    () => ({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ_ITEMS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: item.a,
        },
      })),
    }),
    []
  );

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead
        title="FAQ & Support — BUGICHUGI POS | Help Center & Contact"
        description="Answers about BUGICHUGI POS current capabilities, free-to-start pricing direction, offline boundaries, AI development status and support."
        path="/faq"
        jsonLd={faqJsonLd}
      />

      <PublicNavbar />

      <main>
        {/* Header + Search */}
        <section className="pt-16 pb-14 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-6">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                Help &amp; Documentation
              </p>
              <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight">
                Frequently Asked Questions &amp; Support
              </h1>
              <p className="text-base text-neutral-600 dark:text-neutral-400 max-w-2xl">
                Search clear answers about current product capabilities, free-to-start access, offline sync boundaries, security and features in development.
              </p>
            </div>

            <div className="relative max-w-lg">
              <Search className="w-4 h-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search FAQ questions"
                placeholder="Filter questions (e.g., offline, bKash, AI, pricing)..."
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setOpenIdx(0);
                }}
                className="w-full pl-10 pr-4 py-2.5 rounded-md border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm focus:outline-none focus:border-neutral-950 dark:focus:border-white"
              />
            </div>
          </div>
        </section>

        {/* FAQ Accordion */}
        <section className="py-16 border-b border-neutral-200 dark:border-neutral-800">
          <div className="max-w-5xl mx-auto px-4 sm:px-6">
            {filteredFaqs.length === 0 ? (
              <div className="p-8 rounded-lg border border-dashed border-neutral-300 dark:border-neutral-700 text-center space-y-2">
                <p className="text-sm font-medium">No matching FAQ found for &ldquo;{query}&rdquo;.</p>
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="text-xs font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:underline"
                >
                  Clear filter and show all {FAQ_ITEMS.length} questions
                </button>
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 border-y border-neutral-200 dark:border-neutral-800">
                {filteredFaqs.map((faq, idx) => {
                  const isOpen = openIdx === idx;
                  return (
                    <div key={faq.q} className="py-5">
                      <button
                        type="button"
                        onClick={() => setOpenIdx(isOpen ? null : idx)}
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
                        <p className="text-sm text-neutral-600 dark:text-neutral-400 mt-3 leading-relaxed pr-8">
                          {faq.a}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* Help Center Guides */}
        <section id="help-center" className="py-16 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAFAFA] dark:bg-neutral-950">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 space-y-8">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              <BookOpen className="w-4 h-4" />
              <span>Help Center Onboarding Guides</span>
            </div>
            <div className="grid sm:grid-cols-2 gap-5">
              {HELP_TOPICS.map((guide) => (
                <div key={guide.code} className="p-6 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#111113] space-y-2">
                  <div className="font-mono text-xs text-neutral-500">{guide.code}</div>
                  <h2 className="font-display font-bold text-base text-neutral-950 dark:text-white">{guide.title}</h2>
                  <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{guide.summary}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Contact Support Form */}
        <section id="contact" className="py-16 sm:py-20">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
                Direct Support
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-bold">Contact Support</h2>
              <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
                Need help configuring your workspace, verifying staff roles, or planning a multi-branch launch? Reach BUGICHUGI DIGITAL directly.
              </p>
              <a
                href={`mailto:${platformSettings.supportEmail}`}
                className="inline-flex items-center gap-2 text-sm font-semibold text-neutral-950 dark:text-white hover:text-[#6D28D9] dark:hover:text-[#A78BFA]"
              >
                <Mail className="w-4 h-4" />
                {platformSettings.supportEmail}
              </a>
              <div className="pt-2">
                <Link to="/pricing" className="text-xs font-medium text-neutral-500 hover:text-neutral-950 dark:hover:text-white underline">
                  Review Commercial Preview Pricing →
                </Link>
              </div>
            </div>
            <div className="lg:col-span-7">
              <BookDemoContactForm
                defaultTopic="Technical Support"
                heading="Send a Support or Onboarding Message"
                subheading="Include your workspace email and a short description of your business requirements so our team can assist accurately."
              />
            </div>
          </div>
        </section>
      </main>

      <PublicFooter />
    </div>
  );
}
