import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardList, Package, ShoppingCart, Users, Wallet, ChefHat, ArrowRight } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePos } from '../../context/PosContext';
import { formatBDT } from '../../utils/money';
import { getBusinessProfile } from '../../services/universalBusiness';
import type { BusinessProfile } from '../../types/universalBusiness';
import { resolveBusinessTemplate } from '../../types/businessTemplates';

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4">
      <p className="text-xs text-neutral-500 dark:text-neutral-400">{label}</p>
      <p className="mt-1.5 text-xl font-bold font-mono tabular-nums">{value}</p>
      <p className="mt-1 text-[11px] text-neutral-500">{hint}</p>
    </div>
  );
}

function Action({ to, label, description, icon: Icon }: {
  to: string; label: string; description: string; icon: typeof ShoppingCart;
}) {
  return (
    <Link to={to} className="flex items-center gap-3 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 p-4 hover:border-violet-400 transition-colors">
      <span className="grid h-10 w-10 place-items-center rounded-lg bg-violet-50 text-violet-700 dark:bg-violet-950/50 dark:text-violet-300"><Icon className="h-5 w-5" /></span>
      <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">{label}</span><span className="block text-xs text-neutral-500">{description}</span></span>
      <ArrowRight className="h-4 w-4 text-neutral-400" />
    </Link>
  );
}

export function RoleDashboardPage() {
  const { user } = useAuth();
  const { tenant, orders, products, customers, staff, isLoading, refreshData } = usePos();
  const [businessProfile, setBusinessProfile] = useState<BusinessProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    let active = true;
    if (!tenant?.id) { setBusinessProfile(null); return () => { active = false; }; }
    setProfileLoading(true);
    getBusinessProfile(tenant.id).then((profile) => { if (active) setBusinessProfile(profile); })
      .catch(() => { if (active) setBusinessProfile(null); })
      .finally(() => { if (active) setProfileLoading(false); });
    return () => { active = false; };
  }, [tenant?.id]);
  const role = user?.role || 'MANAGER';
  const todayStart = new Date();
  todayStart.setHours(0, 0, 0, 0);
  const activeOrders = orders.filter((order) => order.status !== 'VOIDED' && order.status !== 'REFUNDED');
  const todayOrders = activeOrders.filter((order) => new Date(order.createdAt).getTime() >= todayStart.getTime());
  const todaySales = todayOrders.reduce((sum, order) => sum + order.totalMinor, 0);
  const pendingOrders = activeOrders.filter((order) => ['PENDING', 'PREPARING'].includes(order.kitchenStatus));
  const outOfStock = products.filter((item) => item.trackStock === true && Number(item.currentStock ?? 0) <= 0);
  const resolvedTemplate = businessProfile?.templateId ? resolveBusinessTemplate(businessProfile.templateId, businessProfile.enabledModules) : null;
  const title = role === 'CASHIER' ? 'Cashier Dashboard' : role === 'KITCHEN_STAFF' ? 'Kitchen Dashboard' : role === 'ADMIN' ? 'Admin Dashboard' : 'Manager Dashboard';

  const links = role === 'CASHIER'
    ? [{ to: '/pos/counter', label: 'Open POS Counter', description: 'Create orders and collect payments', icon: ShoppingCart }, { to: '/pos/customers', label: 'Customers', description: 'Find or register a customer', icon: Users }]
    : role === 'KITCHEN_STAFF'
      ? [{ to: '/pos/kitchen', label: 'Kitchen Display', description: 'View and update active preparation tickets', icon: ChefHat }]
      : [
          { to: '/pos/counter', label: 'Sales & POS', description: 'Create and manage transactions', icon: ShoppingCart },
          { to: '/pos/inventory', label: 'Inventory', description: 'Review stock and low-stock alerts', icon: Package },
          { to: '/pos/suppliers', label: 'Purchasing', description: 'Review suppliers and purchase orders', icon: ClipboardList },
          ...(role === 'ADMIN' ? [{ to: '/pos/staff', label: 'Team & Access', description: 'Manage staff and workspace roles', icon: Users }] : []),
          ...(role === 'ADMIN' ? [{ to: '/pos/reports', label: 'Finance & Reports', description: 'Review financial records and reconciliation', icon: Wallet }] : []),
        ];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-violet-600 dark:text-violet-400">{role.replace('_', ' ')}</p>
          <h1 className="mt-1 font-display text-2xl font-bold tracking-tight">{title}</h1>
          <p className="mt-1 text-xs text-neutral-500">{tenant?.name || 'Business workspace'} · Operational snapshot from recorded workspace data</p>
        </div>
        <button type="button" onClick={() => void refreshData()} disabled={isLoading} className="rounded-lg border border-neutral-200 px-3 py-2 text-xs font-semibold hover:bg-neutral-50 disabled:opacity-60 dark:border-neutral-700 dark:hover:bg-neutral-800">
          {isLoading ? 'Refreshing…' : 'Refresh data'}
        </button>
      </div>

      {role !== 'KITCHEN_STAFF' && (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric label="Today's Sales" value={formatBDT(todaySales)} hint={`${todayOrders.length} recorded transactions`} />
          <Metric label="Today's Orders" value={String(todayOrders.length)} hint="Non-voided, non-refunded orders" />
          {role !== 'CASHIER' && <Metric label="Pending Operations" value={String(pendingOrders.length)} hint="Awaiting preparation or completion" />}
          {role !== 'CASHIER' && <Metric label="Out of Stock" value={String(outOfStock.length)} hint="Stock-tracked catalog items at zero" />}
          {role === 'CASHIER' && <Metric label="Customers" value={String(customers.length)} hint="Workspace customer records" />}
          {role === 'ADMIN' && <Metric label="Team Members" value={String(staff.length)} hint="Workspace staff records" />}
        </div>
      )}

      {role === 'KITCHEN_STAFF' ? (
        <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
          <div className="flex items-center gap-2"><ChefHat className="h-5 w-5 text-violet-600" /><h2 className="font-semibold">Kitchen queue</h2></div>
          <p className="mt-2 text-sm text-neutral-600 dark:text-neutral-300">{pendingOrders.length} orders are pending or being prepared. Open the kitchen display to review tickets and update preparation status.</p>
          <Link to="/pos/kitchen" className="mt-4 inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white">Open Kitchen Display <ArrowRight className="h-3.5 w-3.5" /></Link>
        </section>
      ) : (
        <section className="space-y-3">
          {resolvedTemplate && <div className="rounded-xl border border-neutral-200 bg-white p-4 dark:border-neutral-800 dark:bg-neutral-900"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-[10px] uppercase tracking-wider text-neutral-500">Business template</p><h2 className="mt-1 text-sm font-semibold">{resolvedTemplate.template.label}</h2></div><span className="text-[10px] text-neutral-500">{resolvedTemplate.enabledCapabilities.length} available · {resolvedTemplate.unavailableCapabilities.length} planned</span></div><p className="mt-2 text-xs text-neutral-500">Planned workflows remain disabled until implementation and acceptance tests are complete.</p><div className="mt-3 flex flex-wrap gap-2">{resolvedTemplate.template.recommendedCapabilities.slice(0, 5).map((capabilityId) => { const capability = resolveBusinessTemplate(resolvedTemplate.template.id, businessProfile?.enabledModules).template.recommendedCapabilities.includes(capabilityId) ? capabilityId : null; return capability ? <span key={capability} className={'rounded-full px-2 py-1 text-[10px] ' + (resolvedTemplate.enabledCapabilities.includes(capability) ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300')}>{capability.replaceAll('_', ' ')} · {resolvedTemplate.enabledCapabilities.includes(capability) ? 'Available' : 'Planned'}</span> : null; })}</div></div>}
          {!profileLoading && !businessProfile?.templateId && <p className="text-xs text-neutral-500">No business template has been configured for this workspace yet. Existing workspace data remains unchanged.</p>}
          <h2 className="text-sm font-semibold">Quick actions</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {links.map((item) => <Action key={item.to} {...item} />)}
          </div>
        </section>
      )}

      {role !== 'CASHIER' && role !== 'KITCHEN_STAFF' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2"><ClipboardList className="h-4 w-4 text-violet-600" /><h2 className="text-sm font-semibold">Order attention</h2></div>
            {pendingOrders.length ? <div className="mt-3 space-y-2">{pendingOrders.slice(0, 5).map((order) => <div key={order.clientUuid} className="flex justify-between gap-3 border-b border-neutral-100 py-2 text-xs last:border-0 dark:border-neutral-800"><span className="font-medium">{order.orderNumber}</span><span className="text-neutral-500">{order.kitchenStatus}</span></div>)}</div> : <p className="mt-3 text-xs text-neutral-500">No pending orders in the loaded workspace data.</p>}
          </section>
          <section className="rounded-xl border border-neutral-200 bg-white p-5 dark:border-neutral-800 dark:bg-neutral-900">
            <div className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-amber-600" /><h2 className="text-sm font-semibold">Inventory attention</h2></div>
            {outOfStock.length ? <div className="mt-3 space-y-2">{outOfStock.slice(0, 5).map((item) => <div key={item.id} className="flex justify-between gap-3 border-b border-neutral-100 py-2 text-xs last:border-0 dark:border-neutral-800"><span className="font-medium">{item.name}</span><span className="text-amber-700 dark:text-amber-400">Out of stock</span></div>)}</div> : <p className="mt-3 text-xs text-neutral-500">No zero-balance stock-tracked catalog items in the loaded workspace data.</p>}
          </section>
        </div>
      )}

      {role === 'ADMIN' && <p className="text-[11px] text-neutral-500">Catalog contains {products.length} legacy POS items. Business-template capabilities and advanced workflows are shown only when their readiness and permissions are confirmed.</p>}
    </div>
  );
}
