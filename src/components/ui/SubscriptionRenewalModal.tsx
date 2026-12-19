import React, { useState } from 'react';
import { X, CheckCircle2, CreditCard } from 'lucide-react';
import { apiRequest } from '../../services/api';
import { formatBDT } from '../../utils/money';
import type { BillingCycle, SubscriptionPlanId, TenantBusiness } from '../../types/domain';

const PLAN_OPTIONS: Array<{ id: SubscriptionPlanId; label: string; monthlyMinor: number }> = [
  { id: 'starter', label: 'Starter (1 Branch)', monthlyMinor: 49900 },
  { id: 'growth', label: 'Growth (1–2 Branches)', monthlyMinor: 99900 },
  { id: 'professional', label: 'Professional (Up to 10 Branches)', monthlyMinor: 199900 },
  { id: 'enterprise', label: 'Enterprise (Custom)', monthlyMinor: 0 },
];

export function SubscriptionRenewalModal({
  open,
  onClose,
  tenant,
  annualDiscountPercent = 0,
}: {
  open: boolean;
  onClose: () => void;
  tenant: TenantBusiness;
  annualDiscountPercent?: number;
}) {
  const [planId, setPlanId] = useState<SubscriptionPlanId>(tenant.planId === 'free' ? 'starter' : tenant.planId || 'growth');
  const [billingCycle, setBillingCycle] = useState<BillingCycle>(tenant.billingCycle || 'MONTHLY');
  const [paymentReference, setPaymentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    invoiceNumber: string | null;
    ticketId: string;
    amountMinor: number;
  } | null>(null);

  if (!open) return null;

  const selectedPlan = PLAN_OPTIONS.find((p) => p.id === planId) || PLAN_OPTIONS[1];
  const computedAmountMinor =
    selectedPlan.monthlyMinor === 0
      ? 0
      : billingCycle === 'YEARLY'
        ? Math.round(selectedPlan.monthlyMinor * 12 * ((100 - annualDiscountPercent) / 100))
        : selectedPlan.monthlyMinor;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        ticketId: string;
        invoiceNumber: string | null;
        amountMinor: number;
      }>('/pos/subscription/renewal-request', {
        method: 'POST',
        body: JSON.stringify({
          planId,
          billingCycle,
          paymentReference,
          notes,
        }),
      });
      setResult({
        invoiceNumber: res.invoiceNumber,
        ticketId: res.ticketId,
        amountMinor: res.amountMinor,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit renewal invoice request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <CreditCard className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-display font-bold text-base">Request Plan Renewal Invoice</h3>
              <p className="text-[11px] text-neutral-500">{tenant.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close renewal dialog"
            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {result ? (
          <div className="space-y-4">
            <div className="p-4 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs space-y-1.5">
              <div className="font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Renewal Request Submitted to Billing Desk
              </div>
              {result.invoiceNumber && (
                <div className="font-mono text-neutral-800 dark:text-neutral-200">
                  Invoice #{result.invoiceNumber} · Status: PENDING
                </div>
              )}
              <div className="font-mono text-neutral-600 dark:text-neutral-400">
                Support Ticket #{result.ticketId.slice(0, 12)} · Amount:{' '}
                {result.amountMinor > 0 ? formatBDT(result.amountMinor) : 'Custom Quote'}
              </div>
              <p className="text-neutral-600 dark:text-neutral-300 pt-1 leading-relaxed">
                Super Admin billing verification updates your tenant subscription to ACTIVE once bKash/Nagad/Bank transfer settlement is confirmed.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-full py-2.5 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3.5 text-xs">
            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">Subscription Plan</label>
              <select
                value={planId}
                onChange={(e) => setPlanId(e.target.value as SubscriptionPlanId)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-950 text-sm"
              >
                {PLAN_OPTIONS.map((pl) => (
                  <option key={pl.id} value={pl.id}>
                    {pl.label} — {pl.monthlyMinor > 0 ? `${formatBDT(pl.monthlyMinor)}/mo` : 'Custom'}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">Billing Cycle</label>
              <div className="grid grid-cols-2 gap-2">
                {(['MONTHLY', 'YEARLY'] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setBillingCycle(c)}
                    className={`py-2 px-3 rounded-lg border font-semibold transition-colors ${
                      billingCycle === c
                        ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                        : 'border-neutral-200 dark:border-neutral-700'
                    }`}
                  >
                    {c === 'MONTHLY' ? 'Monthly' : 'Yearly (12 Months)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-3 rounded-lg bg-neutral-100 dark:bg-neutral-800/70 flex items-center justify-between">
              <span className="text-neutral-600 dark:text-neutral-300">Estimated Invoice Total</span>
              <span className="font-mono font-bold text-sm">
                {computedAmountMinor > 0 ? formatBDT(computedAmountMinor) : 'Custom Pricing'}
              </span>
            </div>

            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">
                bKash / Nagad / Bank Reference (Optional)
              </label>
              <input
                type="text"
                maxLength={120}
                placeholder="e.g. bKash TrxID BGH91283X or Invoice Request"
                value={paymentReference}
                onChange={(e) => setPaymentReference(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>

            <div className="space-y-1">
              <label className="font-medium text-neutral-700 dark:text-neutral-300">Additional Notes (Optional)</label>
              <input
                type="text"
                maxLength={160}
                placeholder="Branch count, VAT Mushak invoice request, or callback phone"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm"
              />
            </div>

            {error && <div className="p-2.5 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-600">{error}</div>}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 font-medium"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 rounded-lg bg-violet-600 text-white font-semibold hover:bg-violet-700 disabled:opacity-50"
              >
                {submitting ? 'Submitting...' : 'Submit Renewal Invoice'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
