import {
  Bell,
  Building2,
  CheckCircle2,
  CircleDashed,
  Clock3,
  CreditCard,
  Info,
  LockKeyhole,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { ComponentType } from 'react';

type Provider = {
  id: string;
  name: string;
  description: string;
  integration: string;
  icon: ComponentType<{ className?: string }>;
  readiness: string;
};

const PROVIDERS: Provider[] = [
  {
    id: 'bkash',
    name: 'bKash',
    description: 'Customer checkout and verified merchant payment confirmation.',
    integration: 'bKash Merchant API',
    icon: Wallet,
    readiness: 'Merchant account required',
  },
  {
    id: 'nagad',
    name: 'Nagad',
    description: 'Digital payment collection with transaction verification.',
    integration: 'Nagad Merchant Gateway',
    icon: Wallet,
    readiness: 'Merchant account required',
  },
  {
    id: 'bank',
    name: 'Bank Transfer',
    description: 'Bank-to-bank payments with future statement or API matching.',
    integration: 'Bank API / Statement Feed',
    icon: Building2,
    readiness: 'Business bank integration required',
  },
  {
    id: 'gateway',
    name: 'Other Payment Gateway',
    description: 'A future extension point for supported local payment gateways.',
    integration: 'Provider-specific API + webhook',
    icon: CreditCard,
    readiness: 'Provider selection pending',
  },
];

function ProviderCard({ provider }: { provider: Provider }) {
  const Icon = provider.icon;
  return (
    <article className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold">{provider.name}</h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">{provider.integration}</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 dark:border-amber-900 bg-amber-50 dark:bg-amber-950/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 whitespace-nowrap">
          <CircleDashed className="w-3 h-3" /> Not Connected
        </span>
      </div>
      <p className="text-sm text-neutral-600 dark:text-neutral-400 min-h-10">{provider.description}</p>
      <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-3">
        <span className="text-xs text-neutral-500">{provider.readiness}</span>
        <button type="button" disabled className="px-3 py-2 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-neutral-400 text-xs font-semibold cursor-not-allowed">
          Coming Soon
        </button>
      </div>
    </article>
  );
}

export function PaymentSettingsPage() {
  return (
    <div className="max-w-6xl mx-auto space-y-7">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-400">Workspace Settings</p>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight mt-1">Payment Integrations</h1>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 mt-2 max-w-2xl">
            Prepare your payment channels now. Connect merchant accounts and activate automatic payment verification when your business is ready.
          </p>
        </div>
        <span className="inline-flex items-center gap-2 self-start sm:self-auto rounded-full border border-neutral-200 dark:border-neutral-700 px-3 py-2 text-xs font-medium text-neutral-500">
          <Clock3 className="w-3.5 h-3.5" /> Setup pending
        </span>
      </div>

      <div className="rounded-2xl border border-violet-200 dark:border-violet-900/70 bg-violet-50/70 dark:bg-violet-950/20 p-4 sm:p-5 flex gap-3">
        <Info className="w-5 h-5 text-violet-600 dark:text-violet-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <h2 className="font-semibold text-sm">Placeholder mode — no provider is connected</h2>
          <p className="text-sm text-neutral-600 dark:text-neutral-300">
            These are preparation screens only. BUGICHUGI POS does not currently receive, verify, or automatically mark external payments as paid. No test transaction or simulated confirmation is generated.
          </p>
        </div>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">Payment Providers</h2>
          <span className="text-xs text-neutral-500">4 integration slots</span>
        </div>
        <div className="grid md:grid-cols-2 gap-4">
          {PROVIDERS.map((provider) => <ProviderCard key={provider.id} provider={provider} />)}
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center">
            <Bell className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-semibold">Payment Notifications</h2>
            <p className="text-xs text-neutral-500">Notification workflow preparation</p>
          </div>
          <span className="ml-auto text-[11px] rounded-full border border-neutral-200 dark:border-neutral-700 px-2.5 py-1 text-neutral-500">Not active</span>
        </div>
        <div className="grid sm:grid-cols-2 gap-3">
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/60 p-4">
            <p className="text-sm font-medium">In-app notification</p>
            <p className="text-xs text-neutral-500 mt-1">Payment received alert for authorized workspace users.</p>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/60 p-4">
            <p className="text-sm font-medium">Invoice status update</p>
            <p className="text-xs text-neutral-500 mt-1">Verified payment matched to the correct invoice and amount.</p>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/60 p-4">
            <p className="text-sm font-medium">Transaction history</p>
            <p className="text-xs text-neutral-500 mt-1">Provider reference, verification time and payment status.</p>
          </div>
          <div className="rounded-xl bg-neutral-50 dark:bg-neutral-800/60 p-4">
            <p className="text-sm font-medium">Duplicate protection</p>
            <p className="text-xs text-neutral-500 mt-1">Idempotent processing to prevent double payment recording.</p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-neutral-200 dark:border-neutral-800 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          <h2 className="font-semibold">Security & Activation Requirements</h2>
        </div>
        <ul className="space-y-2 text-sm text-neutral-600 dark:text-neutral-400">
          <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> Server-side payment verification before marking an invoice PAID.</li>
          <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> Provider secrets stored only in a secure server environment, never in browser code.</li>
          <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> Match provider transaction, invoice, tenant and exact amount.</li>
          <li className="flex gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> Verify webhook authenticity and reject duplicate or replayed events.</li>
        </ul>
        <div className="flex items-start gap-2 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs text-neutral-500">
          <LockKeyhole className="w-4 h-4 shrink-0" />
          API credentials and webhook secrets are intentionally not collected or stored in this placeholder release.
        </div>
      </section>
    </div>
  );
}
