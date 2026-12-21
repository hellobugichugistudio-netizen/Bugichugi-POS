import React, { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Route, Routes, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Building2,
  CreditCard,
  Layers,
  Settings2,
  LogOut,
  Plus,
  Store,
  Sun,
  Moon,
  Menu,
  X,
  RefreshCw,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { useAuth } from '../../context/AuthContext';
import { apiRequest } from '../../services/api';
import { formatBDT } from '../../utils/money';
import { HorizontalBreakdown } from '../../components/ui/Charts';
import type {
  TenantBusiness,
  BillingInvoice,
  SaaSProduct,
  SupportTicket,
  AuditLogEntry,
  UserAccount,
  PlatformSettings,
  SubscriptionPlanId,
  SubscriptionStatus,
} from '../../types/domain';

interface AdminOverviewData {
  tenants: TenantBusiness[];
  invoices: BillingInvoice[];
  products: SaaSProduct[];
  tickets: SupportTicket[];
  auditLogs: AuditLogEntry[];
  users: UserAccount[];
  settings: PlatformSettings;
  inquiries: Array<{ id: string; name: string; email: string; company: string; topic: string; message: string; created_at: string }>;
}

const PLAN_PRICES_MINOR: Record<SubscriptionPlanId, number> = {
  free: 0,
  starter: 49900,
  growth: 99900,
  professional: 199900,
  enterprise: 0,
};

export function SuperAdminWorkspace() {
  const navigate = useNavigate();
  const { user, workspaces, logout, theme, toggleTheme, refreshPublicCatalog } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const loadOverview = async () => {
    setLoading(true);
    setLoadError('');
    try {
      const res = await apiRequest<AdminOverviewData>('/admin/overview');
      setData(res);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load Super Admin telemetry.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOverview();
  }, []);

  if (!user) return null;

  return (
    <div className="min-h-screen flex bg-[#FAF9F7] dark:bg-neutral-950 text-neutral-950 dark:text-neutral-100">
      {sidebarOpen && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={() => setSidebarOpen(false)} />}

      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-neutral-950 text-neutral-100 flex flex-col border-r border-neutral-800 transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-neutral-800 shrink-0">
          <Link to="/" className="whitespace-nowrap">
            <BrandLogo inverted compact />
          </Link>
          <button type="button" onClick={() => setSidebarOpen(false)} aria-label="Close sidebar" className="lg:hidden p-1 text-neutral-400">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-4 py-3 border-b border-neutral-800">
          <div className="text-xs font-semibold text-white">Central Super Admin</div>
          <div className="text-[11px] text-violet-300 mt-0.5">Production Control Center</div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {[
            { to: '/admin', label: 'SaaS Overview', icon: LayoutDashboard, end: true },
            { to: '/admin/clients', label: 'Client Management', icon: Building2 },
            { to: '/admin/subscriptions', label: 'Subscriptions & Billing', icon: CreditCard },
            { to: '/admin/products', label: 'Product Entitlements', icon: Layers },
            { to: '/admin/platform', label: 'Platform & Security', icon: Settings2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    isActive ? 'bg-violet-600 text-white' : 'text-neutral-300 hover:text-white hover:bg-neutral-900'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-neutral-800 space-y-2">
          {workspaces.length > 0 && (
            <Link
              to="/workspaces"
              onClick={() => setSidebarOpen(false)}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-violet-300 hover:bg-neutral-900"
            >
              <Store className="w-4 h-4" />
              <span>Restaurant Workspaces</span>
            </Link>
          )}
          <button
            type="button"
            onClick={async () => {
              await logout();
              navigate('/');
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-neutral-400 hover:text-white hover:bg-neutral-900"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 sm:px-6 border-b border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setSidebarOpen(true)} aria-label="Open admin menu" className="lg:hidden p-2 rounded-lg border border-neutral-200 dark:border-neutral-700">
              <Menu className="w-4 h-4" />
            </button>
            <div className="text-xs font-medium text-neutral-600 dark:text-neutral-300">
              Bugichugi Studio · Legacy Platform Control Plane (disabled in Cloudflare staging)
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void loadOverview()} aria-label="Refresh admin overview" className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button type="button" onClick={toggleTheme} aria-label="Toggle color theme" className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800">
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {!data ? (
            loadError ? (
              <div
                role="alert"
                className="max-w-lg mx-auto my-12 p-6 rounded-xl border border-red-200 dark:border-red-900 bg-white dark:bg-neutral-900 space-y-3 text-center"
              >
                <div className="font-display font-bold text-base text-red-700 dark:text-red-300">
                  Failed to Load Super Admin Telemetry
                </div>
                <p className="text-xs text-neutral-600 dark:text-neutral-300">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadOverview()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Retry Telemetry Load
                </button>
              </div>
            ) : (
              <div className="py-16 text-center text-sm text-neutral-500">Loading Super Admin telemetry...</div>
            )
          ) : (
            <Routes>
              <Route index element={<AdminDashboardView data={data} />} />
              <Route path="clients" element={<AdminClientsView data={data} onReload={loadOverview} />} />
              <Route path="subscriptions" element={<AdminSubscriptionsView data={data} onReload={loadOverview} />} />
              <Route
                path="products"
                element={
                  <AdminProductsView
                    data={data}
                    onReload={async () => {
                      await loadOverview();
                      await refreshPublicCatalog();
                    }}
                  />
                }
              />
              <Route
                path="platform"
                element={
                  <AdminPlatformView
                    data={data}
                    onReload={async () => {
                      await loadOverview();
                      await refreshPublicCatalog();
                    }}
                  />
                }
              />
            </Routes>
          )}
        </main>
      </div>
    </div>
  );
}

function AdminDashboardView({ data }: { data: AdminOverviewData }) {
  const stats = useMemo(() => {
    const active = data.tenants.filter((t) => t.subscriptionStatus === 'ACTIVE');
    const trial = data.tenants.filter((t) => t.subscriptionStatus === 'TRIAL');
    const suspended = data.tenants.filter((t) => t.subscriptionStatus === 'SUSPENDED' || t.subscriptionStatus === 'EXPIRED');
    const mrrMinor = active.reduce((acc, t) => acc + (PLAN_PRICES_MINOR[t.planId] || 0), 0);
    const arrMinor = mrrMinor * 12;
    const paidInvoicesMinor = data.invoices.filter((i) => i.status === 'PAID').reduce((acc, i) => acc + i.amountMinor, 0);
    const churnPct = data.tenants.length > 0 ? Math.round((suspended.length / data.tenants.length) * 100) : 0;

    const usageMap = new Map<string, number>();
    for (const t of data.tenants) {
      const prod = data.products.find((p) => p.id === t.industryId)?.name || t.industryId;
      usageMap.set(prod, (usageMap.get(prod) || 0) + 1);
    }

    return {
      total: data.tenants.length,
      active: active.length,
      trial: trial.length,
      suspended: suspended.length,
      mrrMinor,
      arrMinor,
      paidInvoicesMinor,
      churnPct,
      productUsage: Array.from(usageMap.entries()).map(([label, count]) => ({ label, amountMinor: count * 100, subLabel: `${count} tenants` })),
    };
  }, [data]);

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Central Super Admin Dashboard</h1>
        <p className="text-xs text-neutral-500 mt-0.5">Real-time SaaS tenant, subscription, and revenue overview.</p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total SaaS Clients', value: String(stats.total), sub: `${stats.active} Active · ${stats.trial} Trial` },
          { label: 'Active Clients', value: String(stats.active), sub: 'Paid & active subscriptions' },
          { label: 'Trial Clients', value: String(stats.trial), sub: '14-day evaluation period' },
          { label: 'Suspended / Expired', value: String(stats.suspended), sub: `Churn / Suspended rate: ${stats.churnPct}%` },
          { label: 'Monthly Recurring Revenue', value: formatBDT(stats.mrrMinor), sub: 'Active subscription MRR' },
          { label: 'Annual Recurring Revenue', value: formatBDT(stats.arrMinor), sub: 'Projected 12x MRR' },
          { label: 'Collected Subscription Rev.', value: formatBDT(stats.paidInvoicesMinor), sub: 'Paid billing invoices' },
          { label: 'Open Support Tickets', value: String(data.tickets.filter((t) => t.status !== 'RESOLVED').length), sub: `${data.tickets.length} total tickets` },
        ].map((card) => (
          <div key={card.label} className="p-4 sm:p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
            <div className="text-xs text-neutral-500">{card.label}</div>
            <div className="font-display text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1">{card.value}</div>
            <div className="text-[11px] text-neutral-500 mt-1">{card.sub}</div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <h2 className="font-display font-semibold text-base">Product Usage Distribution</h2>
          <HorizontalBreakdown rows={stats.productUsage} />
        </div>

        <div className="lg:col-span-7 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
          <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 font-display font-semibold text-sm">
            Recent Client Registrations
          </div>
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {data.tenants.slice(0, 6).map((t) => (
              <div key={t.id} className="px-5 py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold text-sm">{t.name}</div>
                  <div className="text-neutral-500">
                    {t.ownerName} · {t.email}
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-medium capitalize">{t.planId}</div>
                  <div className={`text-[11px] font-mono ${t.subscriptionStatus === 'ACTIVE' ? 'text-emerald-600' : t.subscriptionStatus === 'TRIAL' ? 'text-violet-600' : 'text-red-600'}`}>
                    {t.subscriptionStatus}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function AdminClientsView({ data, onReload }: { data: AdminOverviewData; onReload: () => Promise<void> }) {
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<TenantBusiness | null>(null);
  const [actionError, setActionError] = useState('');
  const [form, setForm] = useState({
    name: '',
    ownerName: '',
    email: '',
    phone: '+880 ',
    industryId: 'restaurant-pos',
    address: 'Dhaka, Bangladesh',
    planId: 'starter' as SubscriptionPlanId,
    subscriptionStatus: 'TRIAL' as SubscriptionStatus,
  });

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError('');
    try {
      await apiRequest('/admin/clients', { method: 'POST', body: JSON.stringify(form) });
      setModalOpen(false);
      setForm({ name: '', ownerName: '', email: '', phone: '+880 ', industryId: 'restaurant-pos', address: 'Dhaka, Bangladesh', planId: 'starter', subscriptionStatus: 'TRIAL' });
      await onReload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to create SaaS client.');
    }
  };

  const updateClient = async (tenantId: string, patch: Record<string, unknown>) => {
    setActionError('');
    try {
      await apiRequest(`/admin/clients/${tenantId}`, { method: 'PATCH', body: JSON.stringify(patch) });
      await onReload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update SaaS client.');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">SaaS Client Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">Add, approve, activate, suspend, and assign plans/products per tenant.</p>
        </div>
        <button type="button" onClick={() => setModalOpen(true)} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 self-start">
          <Plus className="w-3.5 h-3.5" /> Add SaaS Client
        </button>
      </div>

      {actionError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">Business / Owner</th>
              <th className="py-3 px-4">Industry Product</th>
              <th className="py-3 px-4">Plan</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {data.tenants.map((t) => (
              <tr key={t.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40">
                <td className="py-3 px-4">
                  <div className="font-semibold text-sm">{t.name}</div>
                  <div className="text-neutral-500">{t.ownerName} · {t.email}</div>
                </td>
                <td className="py-3 px-4">
                  <select
                    value={t.industryId}
                    onChange={(e) => void updateClient(t.id, { industryId: e.target.value })}
                    className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                  >
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </td>
                <td className="py-3 px-4">
                  <select
                    value={t.planId}
                    onChange={(e) => void updateClient(t.id, { planId: e.target.value })}
                    className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs capitalize"
                  >
                    <option value="starter">Starter (৳499)</option>
                    <option value="growth">Growth (৳999)</option>
                    <option value="professional">Professional (৳1,999)</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </td>
                <td className="py-3 px-4">
                  <span
                    className={`font-semibold ${
                      t.subscriptionStatus === 'ACTIVE'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : t.subscriptionStatus === 'TRIAL'
                          ? 'text-violet-700 dark:text-violet-400'
                          : 'text-red-600'
                    }`}
                  >
                    {t.subscriptionStatus}
                  </span>
                </td>
                <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                  <button type="button" onClick={() => setSelectedClient(t)} className="text-neutral-600 dark:text-neutral-300 hover:underline">
                    Details
                  </button>
                  {t.subscriptionStatus !== 'ACTIVE' ? (
                    <button
                      type="button"
                      onClick={() => void updateClient(t.id, { subscriptionStatus: 'ACTIVE' })}
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white font-semibold"
                    >
                      Activate
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void updateClient(t.id, { subscriptionStatus: 'SUSPENDED' })}
                      className="px-2.5 py-1 rounded border border-red-400 text-red-600 font-semibold"
                    >
                      Suspend
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form onSubmit={(e) => void handleCreateClient(e)} className="w-full max-w-md rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base">Create SaaS Client</h3>
              <button type="button" onClick={() => setModalOpen(false)} aria-label="Close dialog"><X className="w-4 h-4" /></button>
            </div>
            <input type="text" required placeholder="Business Name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="text" required placeholder="Owner Name" value={form.ownerName} onChange={(e) => setForm((f) => ({ ...f, ownerName: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="email" required placeholder="Owner Email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <input type="text" placeholder="Address" value={form.address} onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))} className="w-full px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm" />
            <div className="grid grid-cols-2 gap-3">
              <select value={form.planId} onChange={(e) => setForm((f) => ({ ...f, planId: e.target.value as SubscriptionPlanId }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
                <option value="starter">Starter (৳499/mo)</option>
                <option value="growth">Growth (৳999/mo)</option>
                <option value="professional">Professional (৳1,999/mo)</option>
                <option value="enterprise">Enterprise</option>
              </select>
              <select value={form.subscriptionStatus} onChange={(e) => setForm((f) => ({ ...f, subscriptionStatus: e.target.value as SubscriptionStatus }))} className="px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-sm">
                <option value="TRIAL">14-Day Trial</option>
                <option value="ACTIVE">Active</option>
              </select>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs">Cancel</button>
              <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">Create Client</button>
            </div>
          </form>
        </div>
      )}

      {selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-lg">{selectedClient.name}</h3>
              <button type="button" onClick={() => setSelectedClient(null)} aria-label="Close client details"><X className="w-4 h-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div><span className="text-neutral-500">Tenant ID:</span> <span className="font-mono">{selectedClient.id}</span></div>
              <div><span className="text-neutral-500">Owner:</span> {selectedClient.ownerName}</div>
              <div><span className="text-neutral-500">Phone:</span> {selectedClient.phone}</div>
              <div><span className="text-neutral-500">Status:</span> {selectedClient.subscriptionStatus}</div>
              <div className="col-span-2"><span className="text-neutral-500">Address:</span> {selectedClient.address}</div>
            </div>
            <div className="border-t border-neutral-200 dark:border-neutral-800 pt-3">
              <div className="text-xs font-semibold mb-2">Client Billing History</div>
              {data.invoices
                .filter((inv) => inv.tenantId === selectedClient.id)
                .map((inv) => (
                  <div key={inv.id} className="flex justify-between text-xs py-1.5 border-b border-neutral-100 dark:border-neutral-800 last:border-0">
                    <span className="font-mono">{inv.invoiceNumber} ({inv.planId})</span>
                    <span>{inv.status} · {formatBDT(inv.amountMinor)}</span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminSubscriptionsView({ data, onReload }: { data: AdminOverviewData; onReload: () => Promise<void> }) {
  const [filter, setFilter] = useState<'ALL' | 'TRIAL' | 'ACTIVE' | 'SUSPENDED'>('ALL');
  const [actionError, setActionError] = useState('');
  const visibleTenants = data.tenants.filter((t) => (filter === 'ALL' ? true : t.subscriptionStatus === filter));

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Subscription &amp; Billing Management</h1>
          <p className="text-xs text-neutral-500 mt-0.5">14-day trial windows, monthly/yearly cycles, renewals, and invoices.</p>
        </div>
        <div className="inline-flex p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-xs">
          {(['ALL', 'TRIAL', 'ACTIVE', 'SUSPENDED'] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={`px-3 py-1.5 rounded font-medium ${filter === f ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'}`}>
              {f}
            </button>
          ))}
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <table className="w-full text-left text-xs sm:text-sm">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
            <tr>
              <th className="py-3 px-4">Tenant</th>
              <th className="py-3 px-4">Plan &amp; Cycle</th>
              <th className="py-3 px-4">Trial Window</th>
              <th className="py-3 px-4">Renewal Date</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {visibleTenants.map((t) => (
              <tr key={t.id}>
                <td className="py-3 px-4 font-semibold">{t.name}</td>
                <td className="py-3 px-4">
                  <select
                    value={t.billingCycle}
                    onChange={async (e) => {
                      setActionError('');
                      try {
                        await apiRequest(`/admin/clients/${t.id}`, { method: 'PATCH', body: JSON.stringify({ billingCycle: e.target.value }) });
                        await onReload();
                      } catch (err) {
                        setActionError(err instanceof Error ? err.message : 'Unable to update billing cycle.');
                      }
                    }}
                    className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs capitalize"
                  >
                    <option value="MONTHLY">{t.planId} · Monthly</option>
                    <option value="YEARLY">{t.planId} · Yearly</option>
                  </select>
                </td>
                <td className="py-3 px-4 font-mono text-neutral-500">
                  {new Date(t.trialStartDate).toLocaleDateString()} → {new Date(t.trialEndDate).toLocaleDateString()}
                </td>
                <td className="py-3 px-4 font-mono">{new Date(t.renewalDate).toLocaleDateString()}</td>
                <td className="py-3 px-4 font-semibold">{t.subscriptionStatus}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 font-display font-semibold text-sm">
          Billing Invoices &amp; Payment History
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500">
            <tr>
              <th className="py-3 px-4">Invoice #</th>
              <th className="py-3 px-4">Client</th>
              <th className="py-3 px-4">Plan</th>
              <th className="py-3 px-4">Issued</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Amount</th>
              <th className="py-3 px-4 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {data.invoices.map((inv) => (
              <tr key={inv.id}>
                <td className="py-3 px-4 font-mono font-semibold">{inv.invoiceNumber}</td>
                <td className="py-3 px-4">{inv.tenantName}</td>
                <td className="py-3 px-4 capitalize">{inv.planId} ({inv.billingCycle})</td>
                <td className="py-3 px-4 font-mono text-neutral-500">{new Date(inv.issuedAt).toLocaleDateString()}</td>
                <td className="py-3 px-4 font-semibold">
                  <span
                    className={
                      inv.status === 'PAID'
                        ? 'text-emerald-600'
                        : inv.status === 'PENDING'
                          ? 'text-amber-600'
                          : inv.status === 'TRIAL'
                            ? 'text-violet-600'
                            : 'text-red-600'
                    }
                  >
                    {inv.status}
                  </span>
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(inv.amountMinor)}</td>
                <td className="py-3 px-4 text-right">
                  {(inv.status === 'PENDING' || inv.status === 'OVERDUE') && (
                    <button
                      type="button"
                      onClick={async () => {
                        setActionError('');
                        try {
                          await apiRequest(`/admin/invoices/${inv.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ status: 'PAID', activateTenant: true }),
                          });
                          await onReload();
                        } catch (err) {
                          setActionError(err instanceof Error ? err.message : 'Unable to mark invoice as paid.');
                        }
                      }}
                      className="px-2.5 py-1 rounded bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 whitespace-nowrap"
                    >
                      Mark Paid &amp; Activate
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function AdminProductsView({ data, onReload }: { data: AdminOverviewData; onReload: () => Promise<void> }) {
  const [actionError, setActionError] = useState('');

  const toggleProduct = async (p: SaaSProduct) => {
    if (p.id === 'restaurant-pos') return; // Core Restaurant POS stays enabled
    setActionError('');
    try {
      await apiRequest(`/admin/products/${p.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          isEnabled: !p.isEnabled,
          status: !p.isEnabled ? 'LIVE' : 'COMING_SOON',
        }),
      });
      await onReload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to update product status.');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Multi-Industry SaaS Product Entitlements</h1>
        <p className="text-xs text-neutral-500 mt-0.5">
          Only 01 — Restaurant POS has its full operational module live today. Products 02–10 reuse the Common SaaS Core and are marked Coming Soon until released.
        </p>
      </div>

      {actionError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.products.map((p) => (
          <div key={p.id} className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-mono text-neutral-500">{p.indexNumber} · {p.code}</span>
                <span className={p.isEnabled ? 'text-emerald-600 font-semibold' : 'text-neutral-500'}>
                  {p.status === 'LIVE' || p.status === 'LIVE_DEMO' ? 'Live' : 'Coming Soon'}
                </span>
              </div>
              <h3 className="font-display font-bold text-base">{p.name}</h3>
              <p className="text-xs text-neutral-500 leading-relaxed">{p.description}</p>
              <div className="text-[11px] text-neutral-600 dark:text-neutral-400">
                Planned: {p.plannedCapabilities.join(' · ')}
              </div>
            </div>

            <div className="pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between">
              <span className="text-xs text-neutral-500">{p.id === 'restaurant-pos' ? 'Core Live Module' : 'Entitlement Gate'}</span>
              <button
                type="button"
                disabled={p.id === 'restaurant-pos'}
                onClick={() => void toggleProduct(p)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  p.id === 'restaurant-pos'
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400 cursor-default'
                    : 'border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800'
                }`}
              >
                {p.id === 'restaurant-pos' ? 'Live & Enabled' : p.isEnabled ? 'Mark Coming Soon' : 'Preview Enable'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function AdminPlatformView({ data, onReload }: { data: AdminOverviewData; onReload: () => Promise<void> }) {
  const [discountPct, setDiscountPct] = useState(String(data.settings.annualDiscountPercent));
  const [trialDays, setTrialDays] = useState(String(data.settings.defaultTrialDays));
  const [savedMsg, setSavedMsg] = useState('');
  const [actionError, setActionError] = useState('');

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setActionError('');
    try {
      await apiRequest('/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          annualDiscountPercent: Number(discountPct) || 0,
          defaultTrialDays: Number(trialDays) || 14,
        }),
      });
      setSavedMsg('Platform settings saved and synced to public pricing.');
      await onReload();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save platform settings.');
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="font-display text-2xl font-bold tracking-tight">Platform Settings, Tickets &amp; Security Audit</h1>
      </div>

      {actionError && (
        <div role="alert" className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center justify-between gap-3">
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError('')} aria-label="Dismiss error" className="p-1">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={(e) => void saveSettings(e)} className="lg:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <h2 className="font-display font-semibold text-base">Commercial &amp; Trial Configuration</h2>
          <div>
            <label className="text-xs text-neutral-500">Configurable Annual Discount (%)</label>
            <input type="number" min={0} max={50} value={discountPct} onChange={(e) => setDiscountPct(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
          </div>
          <div>
            <label className="text-xs text-neutral-500">Default Free Trial Days</label>
            <input type="number" min={1} max={60} value={trialDays} onChange={(e) => setTrialDays(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-transparent text-sm font-mono" />
          </div>
          {savedMsg && <div className="text-xs text-emerald-700 dark:text-emerald-400">{savedMsg}</div>}
          <button type="submit" className="px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold">
            Save Platform Settings
          </button>
        </form>

        <div className="lg:col-span-7 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-base">Tenant Support Tickets</h2>
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
            {data.tickets.map((t) => (
              <div key={t.id} className="py-3 flex items-center justify-between gap-4">
                <div>
                  <div className="font-semibold">{t.subject}</div>
                  <div className="text-neutral-500">{t.tenantName} · Priority: {t.priority}</div>
                </div>
                <select
                  value={t.status}
                  onChange={async (e) => {
                    setActionError('');
                    try {
                      await apiRequest(`/admin/tickets/${t.id}`, { method: 'PATCH', body: JSON.stringify({ status: e.target.value }) });
                      await onReload();
                    } catch (err) {
                      setActionError(err instanceof Error ? err.message : 'Unable to update ticket status.');
                    }
                  }}
                  className="px-2 py-1 rounded border border-neutral-200 dark:border-neutral-700 bg-transparent text-xs"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN PROGRESS</option>
                  <option value="RESOLVED">RESOLVED</option>
                </select>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-base">Platform User Directory ({data.users.length})</h2>
          <div className="space-y-2 max-h-[260px] overflow-y-auto text-xs">
            {data.users.map((u) => (
              <div key={u.id} className="py-2 border-b border-neutral-100 dark:border-neutral-800 flex justify-between">
                <div>
                  <div className="font-medium">{u.name}</div>
                  <div className="text-neutral-500">{u.email}</div>
                </div>
                <span className="font-mono text-neutral-500">{u.role}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3">
          <h2 className="font-display font-semibold text-base">Security Audit Logs</h2>
          <div className="space-y-2 max-h-[260px] overflow-y-auto text-xs">
            {data.auditLogs.map((log) => (
              <div key={log.id} className="py-2 border-b border-neutral-100 dark:border-neutral-800">
                <div className="flex justify-between font-medium">
                  <span>{log.action} · {log.actorName}</span>
                  <span className="font-mono text-neutral-500">{new Date(log.createdAt).toLocaleString()}</span>
                </div>
                <div className="text-neutral-500">{log.details}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
