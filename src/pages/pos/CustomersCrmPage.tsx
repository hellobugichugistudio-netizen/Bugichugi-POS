import React, { useMemo, useState } from 'react';
import { Plus, Search, X, CheckCircle2, AlertCircle, Download, Pencil, History } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { formatBDT, minorToBdt } from '../../utils/money';
import type { CustomerProfile } from '../../types/domain';

export function CustomersCrmPage() {
  const { customers, orders, refreshData } = usePos();
  const [search, setSearch] = useState('');
  const [segmentFilter, setSegmentFilter] = useState<'ALL' | 'VIP' | 'REGULAR' | 'NEW'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editTarget, setEditTarget] = useState<CustomerProfile | null>(null);
  const [historyTarget, setHistoryTarget] = useState<CustomerProfile | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [form, setForm] = useState({ name: '', phone: '+880 ', email: '', notes: '', segment: 'NEW' as CustomerProfile['segment'] });
  const [editForm, setEditForm] = useState({
    name: '',
    phone: '',
    email: '',
    segment: 'NEW' as CustomerProfile['segment'],
    loyaltyPoints: '0',
    notes: '',
  });

  const enrichedCustomers = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'VOIDED' && o.status !== 'REFUNDED');
    return customers.map((c) => {
      const custOrders = validOrders.filter((o) => o.customerId === c.id);
      const totalSpentMinor = custOrders.reduce((acc, o) => acc + o.totalMinor, 0);
      return {
        ...c,
        orderCount: custOrders.length,
        totalSpentMinor,
        lastOrderAt: custOrders[0]?.createdAt || null,
      };
    });
  }, [customers, orders]);

  const vipCount = enrichedCustomers.filter((c) => c.segment === 'VIP').length;
  const repeatCount = enrichedCustomers.filter((c) => c.orderCount >= 2).length;
  const totalLoyaltyPoints = enrichedCustomers.reduce((acc, c) => acc + c.loyaltyPoints, 0);

  const filtered = enrichedCustomers
    .filter((c) => (segmentFilter === 'ALL' ? true : c.segment === segmentFilter))
    .filter((c) =>
      search.trim()
        ? c.name.toLowerCase().includes(search.toLowerCase()) || c.phone.includes(search) || c.email.toLowerCase().includes(search.toLowerCase())
        : true
    );

  const historyOrders = useMemo(() => {
    if (!historyTarget) return [];
    return orders.filter((o) => o.customerId === historyTarget.id);
  }, [orders, historyTarget]);

  const handleAddCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      const savedName = form.name.trim();
      await apiRequest('/pos/customers', { method: 'POST', body: JSON.stringify(form) });
      setModalOpen(false);
      setForm({ name: '', phone: '+880 ', email: '', notes: '', segment: 'NEW' });
      setStatusMsg(`Added customer profile "${savedName}".`);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save customer profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const openEditModal = (customer: CustomerProfile) => {
    setEditTarget(customer);
    setEditForm({
      name: customer.name,
      phone: customer.phone,
      email: customer.email,
      segment: customer.segment,
      loyaltyPoints: String(customer.loyaltyPoints),
      notes: customer.notes || '',
    });
  };

  const handleUpdateCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget || submitting) return;
    setSubmitting(true);
    setErrorMsg('');
    setStatusMsg('');
    try {
      await apiRequest(`/pos/customers/${editTarget.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editForm.name.trim(),
          phone: editForm.phone.trim(),
          email: editForm.email.trim(),
          segment: editForm.segment,
          loyaltyPoints: Math.max(0, Math.round(Number(editForm.loyaltyPoints) || 0)),
          notes: editForm.notes.trim(),
        }),
      });
      setStatusMsg(`Updated customer profile "${editForm.name.trim()}".`);
      setEditTarget(null);
      await refreshData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update customer profile.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleExportCsv = () => {
    const header = 'Name,Phone,Email,Segment,Orders,TotalSpentBDT,LoyaltyPoints,Notes\n';
    const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const rows = filtered
      .map((c) =>
        [
          esc(c.name),
          esc(c.phone),
          esc(c.email),
          c.segment,
          String(c.orderCount),
          String(minorToBdt(c.totalSpentMinor)),
          String(c.loyaltyPoints),
          esc(c.notes || ''),
        ].join(',')
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bugichugi-customers.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Customer CRM</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            {customers.length} profiles · {repeatCount} repeat guests computed from actual recorded orders
          </p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
          >
            <Plus className="w-3.5 h-3.5" /> Add Customer
          </button>
        </div>
      </div>

      {/* 4-Card CRM KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Profiles', value: String(customers.length), sub: 'Tracked restaurant guests' },
          { label: 'VIP Guests', value: String(vipCount), sub: 'Priority loyalty tier' },
          { label: 'Repeat Guests (2+ Orders)', value: String(repeatCount), sub: 'Verified by order history' },
          { label: 'Total Loyalty Points', value: totalLoyaltyPoints.toLocaleString(), sub: 'Across active profiles' },
        ].map((kpi) => (
          <div key={kpi.label} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <div className="text-xs text-neutral-500">{kpi.label}</div>
            <div className="font-display text-2xl font-bold font-mono tabular-nums mt-1">{kpi.value}</div>
            <div className="text-[11px] text-neutral-500 mt-0.5">{kpi.sub}</div>
          </div>
        ))}
      </div>

      {statusMsg && (
        <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 shrink-0" />{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')} aria-label="Dismiss notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" />{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg('')} aria-label="Dismiss error"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input type="text" placeholder="Search name, phone, email..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-sm" />
        </div>
        <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
          {(['ALL', 'VIP', 'REGULAR', 'NEW'] as const).map((seg) => (
            <button
              key={seg}
              type="button"
              onClick={() => setSegmentFilter(seg)}
              className={`px-3 py-1.5 rounded font-medium ${segmentFilter === seg ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}
            >
              {seg}
            </button>
          ))}
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">Customer</th>
              <th className="py-3 px-4">Contact</th>
              <th className="py-3 px-4">Segment</th>
              <th className="py-3 px-4 text-right">Orders</th>
              <th className="py-3 px-4 text-right">Total Spending</th>
              <th className="py-3 px-4 text-right">Loyalty Pts</th>
              <th className="py-3 px-4">Notes</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-10 px-4 text-center text-neutral-500">
                  {customers.length === 0
                    ? 'No customer profiles recorded yet. Add your first guest profile or attach a customer at checkout.'
                    : 'No customers match the current search or segment filter.'}
                </td>
              </tr>
            ) : (
              filtered.map((c) => (
                <tr key={c.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                  <td className="py-3 px-4 font-semibold">{c.name}</td>
                  <td className="py-3 px-4 text-neutral-500">
                    <div>{c.phone}</div>
                    <div>{c.email || '—'}</div>
                  </td>
                  <td className="py-3 px-4 font-medium">
                    <span className={c.segment === 'VIP' ? 'text-violet-700 dark:text-violet-400 font-semibold' : ''}>
                      {c.segment}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    <button
                      type="button"
                      onClick={() => setHistoryTarget(c)}
                      className="text-violet-700 dark:text-violet-400 hover:underline font-semibold"
                    >
                      {c.orderCount}
                    </button>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(c.totalSpentMinor)}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-violet-700 dark:text-violet-400">{c.loyaltyPoints}</td>
                  <td className="py-3 px-4 text-neutral-500 max-w-xs truncate">{c.notes || '—'}</td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setHistoryTarget(c)}
                        className="inline-flex items-center gap-1 text-neutral-600 dark:text-neutral-300 hover:underline"
                      >
                        <History className="w-3.5 h-3.5" /> History
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(c)}
                        className="inline-flex items-center gap-1 text-violet-700 dark:text-violet-400 hover:underline"
                      >
                        <Pencil className="w-3.5 h-3.5" /> Edit
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Add Customer Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleAddCustomer(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Add Customer Profile</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close add customer dialog"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" required placeholder="Full Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="tel" required placeholder="Phone (+880...)" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="email" placeholder="Email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <select value={form.segment} onChange={(e) => setForm((f) => ({ ...f, segment: e.target.value as CustomerProfile['segment'] }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
              <option value="NEW">New Customer</option>
              <option value="REGULAR">Regular Guest</option>
              <option value="VIP">VIP Member</option>
            </select>
            <textarea rows={2} placeholder="Preferences / Notes" value={form.notes} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save Customer'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Profile / Loyalty Modal */}
      {editTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleUpdateCustomer(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Edit Customer Profile</h3>
              <button type="button" onClick={() => setEditTarget(null)} aria-label="Close edit customer dialog"><X className="w-4 h-4" /></button>
            </div>
            <div>
              <label className="text-[11px] text-neutral-500">Full Name</label>
              <input type="text" required value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-neutral-500">Phone</label>
                <input type="tel" required value={editForm.phone} onChange={(e) => setEditForm((f) => ({ ...f, phone: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
              </div>
              <div>
                <label className="text-[11px] text-neutral-500">Email</label>
                <input type="email" value={editForm.email} onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-[11px] text-neutral-500">Segment</label>
                <select value={editForm.segment} onChange={(e) => setEditForm((f) => ({ ...f, segment: e.target.value as CustomerProfile['segment'] }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
                  <option value="NEW">New Customer</option>
                  <option value="REGULAR">Regular Guest</option>
                  <option value="VIP">VIP Member</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-neutral-500">Loyalty Points</label>
                <input type="number" min={0} value={editForm.loyaltyPoints} onChange={(e) => setEditForm((f) => ({ ...f, loyaltyPoints: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
              </div>
            </div>
            <div>
              <label className="text-[11px] text-neutral-500">Preferences / Dietary Notes</label>
              <textarea rows={2} value={editForm.notes} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditTarget(null)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" disabled={submitting} className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold disabled:opacity-50">
                {submitting ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Customer Order History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-2xl rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div>
                <h3 className="font-display font-bold text-base">Order History · {historyTarget.name}</h3>
                <p className="text-xs text-neutral-500">
                  {historyTarget.phone} · {historyTarget.segment} · {historyTarget.loyaltyPoints} pts
                </p>
              </div>
              <button type="button" onClick={() => setHistoryTarget(null)} aria-label="Close customer order history dialog"><X className="w-4 h-4" /></button>
            </div>

            <div className="overflow-y-auto flex-1">
              {historyOrders.length === 0 ? (
                <p className="py-10 text-center text-xs text-neutral-500">No orders attached to this customer profile yet.</p>
              ) : (
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
                    <tr>
                      <th className="py-2 pr-3">Order #</th>
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Channel</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 pl-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {historyOrders.map((o) => (
                      <tr key={o.clientUuid}>
                        <td className="py-2.5 pr-3 font-mono font-semibold">{o.orderNumber}</td>
                        <td className="py-2.5 px-3 text-neutral-500">{new Date(o.createdAt).toLocaleString()}</td>
                        <td className="py-2.5 px-3">{o.orderType.replace('_', '-')}</td>
                        <td className="py-2.5 px-3 font-medium">{o.status}</td>
                        <td className="py-2.5 pl-3 text-right font-mono tabular-nums font-semibold">{formatBDT(o.totalMinor)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
