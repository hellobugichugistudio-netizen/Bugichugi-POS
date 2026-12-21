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
    seoDescription: 'How BUGICHUGI POS handles business accounts, Google Authentication, Cloud Firestore operational records, and local browser persistence.',
    path: '/privacy',
    updated: '2026',
    sections: [
      {
        heading: '1. Information Processed',
        body: 'When you sign in via verified Google Authentication and create a business workspace on BUGICHUGI POS, we store your business identity (outlet name, address, phone, owner contact email) and operational POS data (menus, orders, inventory, staff emails, and customer records) scoped strictly to your tenant ID.',
      },
      {
        heading: '2. Local Browser Storage & Offline Sync',
        body: 'To support uninterrupted billing during connectivity loss, BUGICHUGI POS stores menu catalogs and pending offline transactions inside your browser IndexedDB storage until synchronization completes with Cloud Firestore.',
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
    seoDescription: 'Operational terms covering permanent free workspaces, proposed commercial pricing previews, manual payment logging, and roadmap disclosures for BUGICHUGI POS.',
    path: '/terms',
    updated: '2026',
    sections: [
      {
        heading: '1. Service Scope & Honest Capability Boundaries',
        body: 'BUGICHUGI POS provides live Restaurant POS functionality (counter billing, KDS, tables, recipe costing, and offline IndexedDB queuing). Vertical modules labeled Expansion Roadmap or Future Expansion, as well as AI capabilities labeled Coming Soon, are informational previews and are not guaranteed active features until officially launched.',
      },
      {
        heading: '2. Payment Settlement Verification',
        body: 'Counter tenders recorded as Cash, bKash, Nagad, Card, or Bank Transfer operate as manual reconciliation records unless dedicated merchant gateway integrations are explicitly configured and approved.',
      },
      {
        heading: '3. Commercial Preview Pricing',
        body: 'Publicly listed commercial preview tiers (Starter, Grow, Growth+, Enterprise) represent proposed launch pricing and remain subject to final confirmation before live billing activation.',
      },
    ],
  },
  'data-protection': {
    title: 'Data Protection & Security',
    seoTitle: 'Data Protection — BUGICHUGI POS',
    seoDescription: 'Tenant isolation, Firestore Security Rules, role-based access control, and immutable cost snapshots inside BUGICHUGI POS.',
    path: '/data-protection',
    updated: '2026',
    sections: [
      {
        heading: '1. Strict Tenant Isolation',
        body: 'Every restaurant business operates inside a segregated tenant boundary in Cloud Firestore. Database Security Rules verify Firebase Authentication tokens and tenant membership before allowing read or write access.',
      },
      {
        heading: '2. Role-Based Access Control (RBAC)',
        body: 'Workspace permissions separate Super Admin, Owner, Manager, Cashier, and Kitchen Staff privileges. Sensitive financial settings and staff privilege assignments are guarded both in the interface and at Cloud Firestore Security Rule evaluation.',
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
