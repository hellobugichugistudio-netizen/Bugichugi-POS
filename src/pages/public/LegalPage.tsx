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

// Keep public disclosures accurate across the supported Firebase and Cloudflare deployment paths.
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
    seoDescription: 'How BUGICHUGI POS handles business accounts, supported sign-in methods, cloud-hosted operational records, and local browser persistence.',
    path: '/privacy',
    updated: '2026',
    sections: [
      {
        heading: '1. Information Processed',
        body: 'When you sign in using a supported authentication method and create a BUGICHUGI POS workspace, the service processes business identity details (such as outlet name, address, phone and owner contact email) and operational records (such as menus, orders, inventory, staff accounts and customer records). Workspace records are scoped to the relevant business account.',
      },
      {
        heading: '2. Local Browser Storage & Offline Sync',
        body: 'Selected cached catalog data and pending offline transactions may be stored in your browser IndexedDB. When connectivity returns, queued changes are synchronized through the configured cloud API. Availability of offline data depends on what was successfully cached before the connection was lost.',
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
        body: 'BUGICHUGI POS is currently focused on Restaurant POS workflows. Specific features may vary by deployment, account configuration and plan. Modules labeled Expansion Roadmap or Future Expansion, and AI capabilities labeled Coming Soon or In Development, are not available in the public production experience unless explicitly announced as launched.',
      },
      {
        heading: '2. Payment Settlement Verification',
        body: 'Cash, bKash, Nagad, Card and Bank Transfer entries are manual reconciliation records. Automated merchant verification, payment webhooks and automatic recurring billing are not active unless a future release explicitly states otherwise.',
      },
      {
        heading: '3. Commercial Preview Pricing',
        body: 'Plan names, prices, trial periods, usage limits and payment terms are governed by the current plan details shown in the active product experience and must be reviewed before purchase. Preview or proposed pricing is not a binding offer until confirmed in the applicable checkout or written commercial agreement.',
      },
    ],
  },
  'data-protection': {
    title: 'Data Protection & Security',
    seoTitle: 'Data Protection — BUGICHUGI POS',
    seoDescription: 'Workspace data isolation, server-side access controls, role-based permissions, and operational record integrity in BUGICHUGI POS.',
    path: '/data-protection',
    updated: '2026',
    sections: [
      {
        heading: '1. Strict Tenant Isolation',
        body: 'Each business workspace is separated by a tenant boundary. The active backend verifies the authenticated session and workspace membership, and scopes operational data access to the selected business.',
      },
      {
        heading: '2. Role-Based Access Control (RBAC)',
        body: 'Workspace permissions separate Super Admin, Owner, Manager, Cashier and Kitchen Staff privileges. Sensitive financial settings and staff privilege assignments are guarded in the interface and by server-side authorization checks.',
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
