import React from 'react';
import { Link } from 'react-router-dom';
import { SeoHead } from '../../components/SeoHead';
import { PublicNavbar } from '../../components/public/PublicNavbar';
import { PublicFooter } from '../../components/public/PublicFooter';
import { useAuth } from '../../context/AuthContext';

export type LegalMode = 'privacy' | 'terms' | 'data-protection';

interface LegalPageProps {
  mode: LegalMode;
}

const LEGAL_COPY: Record<
  LegalMode,
  {
    title: string;
    seoTitle: string;
    seoDescription: string;
    path: string;
    updated: string;
    sections: Array<{ heading: string; body: string }>;
  }
> = {
  privacy: {
    title: 'Privacy Policy',
    seoTitle: 'Privacy Policy — BUGICHUGI POS',
    seoDescription: 'How BUGICHUGI POS handles business accounts, Google Authentication, Cloudflare D1 operational records, and local browser persistence.',
    path: '/privacy',
    updated: '2026',
    sections: [
      {
        heading: '1. Information Processed',
        body: 'When you sign in via verified Google Authentication and create a business workspace on BUGICHUGI POS, we store your business identity (business name, category, address, phone, owner contact email) and operational POS data (menus, orders, inventory, staff emails, and customer records) scoped strictly to your tenant ID.',
      },
      {
        heading: '2. Local Browser Storage & Offline Sync',
        body: 'To support uninterrupted billing during connectivity loss, BUGICHUGI POS stores menu catalogs and pending offline transactions inside your browser IndexedDB storage until synchronization completes with Cloudflare D1.',
      },
      {
        heading: '3. Inquiry Submissions',
        body: 'Details submitted through our public walkthrough and support contact forms (name, email, phone, company, topic, and message) are recorded solely for product onboarding and customer support communication.',
      },
    ],
  },
  terms: {
    title: 'Terms & Conditions',
    seoTitle: 'Terms & Conditions — BUGICHUGI POS',
    seoDescription: 'Operational terms covering trial workspaces, available business tools, manual payment logging, and product capability boundaries for BUGICHUGI POS.',
    path: '/terms',
    updated: '2026',
    sections: [
      {
        heading: '1. Service Scope & Honest Capability Boundaries',
        body: 'BUGICHUGI POS provides a flexible business workspace, product and service catalog, team access, and operational tools where enabled. Some specialized POS workflows are industry-specific and may not be available for every business type. The universal product/service catalog is currently managed separately from legacy POS counter and invoice workflows.',
      },
      {
        heading: '2. Payment Settlement Verification',
        body: 'Counter tenders recorded as Cash, bKash, Nagad, Card, or Bank Transfer operate as manual reconciliation records unless dedicated merchant gateway integrations are explicitly configured and approved.',
      },
      {
        heading: '3. Trial & Subscription Availability',
        body: 'New signups currently begin with a 14-day trial workspace. Paid subscription plans and self-serve online billing are not currently activated. Any future prices and plan limits will be published after final approval.',
      },
    ],
  },
  'data-protection': {
    title: 'Data Protection & Security',
    seoTitle: 'Data Protection — BUGICHUGI POS',
    seoDescription: 'Tenant isolation, Cloudflare Worker authorization, role-based access control, and immutable cost snapshots inside BUGICHUGI POS.',
    path: '/data-protection',
    updated: '2026',
    sections: [
      {
        heading: '1. Strict Tenant Isolation',
        body: 'Business records are stored within workspace-scoped data boundaries. Cloudflare Worker endpoints authenticate requests and enforce server-side authorization checks for workspace membership and access.',
      },
      {
        heading: '2. Role-Based Access Control (RBAC)',
        body: 'Workspace permissions separate Super Admin, Owner, Manager, Cashier, and Kitchen Staff privileges. Sensitive operations are guarded through server-side role checks; interface controls are not treated as the sole security boundary.',
      },
      {
        heading: '3. Accounting & Sync Integrity',
        body: 'Orders enforce deterministic BDT minor-unit integer calculations, UUID client idempotency keys against duplicate offline replays, and immutable historical recipe cost snapshots at creation time.',
      },
    ],
  },
};

export function LegalPage({ mode }: LegalPageProps) {
  const { platformSettings } = useAuth();
  const doc = LEGAL_COPY[mode];

  return (
    <div className="min-h-screen bg-white text-neutral-950 dark:bg-[#09090B] dark:text-neutral-100">
      <SeoHead title={doc.seoTitle} description={doc.seoDescription} path={doc.path} />
      <PublicNavbar />

      <main className="py-16 sm:py-20">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="space-y-3 border-b border-neutral-200 dark:border-neutral-800 pb-6">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#6D28D9] dark:text-[#A78BFA]">
              BUGICHUGI DIGITAL · Legal &amp; Governance
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight">{doc.title}</h1>
            <p className="text-xs font-mono text-neutral-500">Effective Notice Year: {doc.updated}</p>
          </div>

          <div className="space-y-8">
            {doc.sections.map((s) => (
              <section key={s.heading} className="space-y-2.5">
                <h2 className="font-display text-lg font-bold text-neutral-950 dark:text-white">{s.heading}</h2>
                <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">{s.body}</p>
              </section>
            ))}
          </div>

          <div className="pt-6 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-4 text-xs text-neutral-600 dark:text-neutral-400">
            <span>
              Questions? Contact{' '}
              <a href={`mailto:${platformSettings.supportEmail}`} className="font-semibold underline text-neutral-950 dark:text-white">
                {platformSettings.supportEmail}
              </a>
            </span>
            <Link to="/support" className="font-semibold text-[#6D28D9] dark:text-[#A78BFA] hover:underline">
              Visit Help Center →
            </Link>
          </div>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
