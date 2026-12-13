import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Receipt, AlertTriangle, ChefHat, RefreshCw, CheckCircle2, Circle, Sparkles } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { usePos } from '../../context/PosContext';
import { apiRequest } from '../../services/api';
import { calculateFinancialReport } from '../../services/financialReports';
import { formatBDT } from '../../utils/money';
import { RevenueBarChart, HorizontalBreakdown } from '../../components/ui/Charts';
import { ReceiptModal } from '../../components/ui/ReceiptModal';
import type { PosOrder } from '../../types/domain';

export function DashboardPage() {
  const { user } = useAuth();
  const { tenant, products, tables, staff, orders, customers, ingredients, isLoading, refreshData } = usePos();
  const [dateRange, setDateRange] = useState<'TODAY' | 'WEEK' | 'MONTH' | 'ALL'>('MONTH');
  const [chartView, setChartView] = useState<'DAILY' | 'WEEKLY' | 'MONTHLY'>('DAILY');
  const [receiptOrder, setReceiptOrder] = useState<PosOrder | null>(null);
  const [receiptMode, setReceiptMode] = useState<'RECEIPT' | 'KOT'>('RECEIPT');
  const [checklistDismissed, setChecklistDismissed] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('bugichugi_onboarding_checklist_dismissed') === '1';
    } catch {
      return false;
    }
  });
  const [loadingStarterMenu, setLoadingStarterMenu] = useState(false);
  const [starterMenuMsg, setStarterMenuMsg] = useState('');
  const [starterMenuErr, setStarterMenuErr] = useState('');

  const handleLoadStarterMenu = async () => {
    if (loadingStarterMenu) return;
    setLoadingStarterMenu(true);
    setStarterMenuErr('');
    setStarterMenuMsg('');
    try {
      const res = await apiRequest<{
        ok: boolean;
        alreadyPopulated: boolean;
        categoriesCreated: number;
        ingredientsCreated: number;
        productsCreated: number;
      }>('/pos/starter-menu', { method: 'POST' });
      await refreshData();
      setStarterMenuMsg(
        res.alreadyPopulated
          ? 'Menu items already exist in this workspace.'
          : `Added ${res.productsCreated} starter dishes, ${res.ingredientsCreated} ingredients, and ${res.categoriesCreated} categories.`
      );
    } catch (err) {
      setStarterMenuErr(err instanceof Error ? err.message : 'Unable to load starter menu.');
    } finally {
      setLoadingStarterMenu(false);
    }
  };

  const handleDismissChecklist = () => {
    setChecklistDismissed(true);
    try {
      window.localStorage.setItem('bugichugi_onboarding_checklist_dismissed', '1');
    } catch {
      // Ignore storage failures
    }
  };

  const hasLinkedRecipes = products.some((p) => p.recipe.length > 0);
  const showOnboardingChecklist =
    Boolean(tenant) && !checklistDismissed && (products.length === 0 || orders.length === 0 || !hasLinkedRecipes);

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfWeek = now.getTime() - 7 * 86400000;
  const startOfMonth = now.getTime() - 30 * 86400000;

  const metrics = useMemo(() => {
    const validOrders = orders.filter((o) => o.status !== 'VOIDED' && o.status !== 'REFUNDED');
    const todayOrders = validOrders.filter((o) => new Date(o.createdAt).getTime() >= startOfToday);
    const monthOrders = validOrders.filter((o) => new Date(o.createdAt).getTime() >= startOfMonth);

    const filteredOrders = validOrders.filter((o) => {
      const ts = new Date(o.createdAt).getTime();
      if (dateRange === 'TODAY') return ts >= startOfToday;
      if (dateRange === 'WEEK') return ts >= startOfWeek;
      if (dateRange === 'MONTH') return ts >= startOfMonth;
      return true;
    });

    const todaySalesMinor = todayOrders.reduce((acc, o) => acc + o.totalMinor, 0);
    const monthlyRevenueMinor = monthOrders.reduce((acc, o) => acc + o.totalMinor, 0);
    const filteredRevenueMinor = filteredOrders.reduce((acc, o) => acc + o.totalMinor, 0);
    const avgOrderValueMinor = filteredOrders.length > 0 ? Math.round(filteredRevenueMinor / filteredOrders.length) : 0;
    const pendingOrdersCount = validOrders.filter((o) => o.kitchenStatus === 'PENDING' || o.kitchenStatus === 'PREPARING').length;
    const lowStockIngredients = ingredients.filter((i) => i.currentStock <= i.minStockLevel);

    const filteredFinancial = calculateFinancialReport(filteredOrders, [], ingredients, [], []);
    const grossProfitEstimateMinor = filteredFinancial.grossProfitMinor;
    const isVerifiedProfit = filteredFinancial.isVerifiedProfit;
    const cogsCoveragePct = filteredFinancial.cogsCoveragePct;
    const grossMarginPct = filteredFinancial.grossMarginPct;

    // Daily Sales (last 7 days)
    const dailyMap = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86400000);
      const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      dailyMap.set(key, 0);
    }
    for (const o of validOrders) {
      const d = new Date(o.createdAt);
      const key = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      if (dailyMap.has(key)) {
        dailyMap.set(key, (dailyMap.get(key) || 0) + o.totalMinor);
      }
    }

    // Weekly Revenue (last 4 weeks)
    const weeklySeries = [
      { label: 'Wk -3', valueMinor: 0 },
      { label: 'Wk -2', valueMinor: 0 },
      { label: 'Wk -1', valueMinor: 0 },
      { label: 'This Wk', valueMinor: 0 },
    ];
    for (const o of validOrders) {
      const ageDays = Math.floor((now.getTime() - new Date(o.createdAt).getTime()) / 86400000);
      if (ageDays >= 0 && ageDays < 7) weeklySeries[3].valueMinor += o.totalMinor;
      else if (ageDays >= 7 && ageDays < 14) weeklySeries[2].valueMinor += o.totalMinor;
      else if (ageDays >= 14 && ageDays < 21) weeklySeries[1].valueMinor += o.totalMinor;
      else if (ageDays >= 21 && ageDays < 28) weeklySeries[0].valueMinor += o.totalMinor;
    }

    // Monthly Sales Trend
    const monthlyMap = new Map<string, number>();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      monthlyMap.set(d.toLocaleDateString('en-US', { month: 'short' }), 0);
    }
    for (const o of validOrders) {
      const mKey = new Date(o.createdAt).toLocaleDateString('en-US', { month: 'short' });
      if (monthlyMap.has(mKey)) monthlyMap.set(mKey, (monthlyMap.get(mKey) || 0) + o.totalMinor);
    }

    // Top-selling items
    const itemStats = new Map<string, { name: string; qty: number; revenueMinor: number }>();
    for (const o of filteredOrders) {
      for (const it of o.items) {
        const prev = itemStats.get(it.productName) || { name: it.productName, qty: 0, revenueMinor: 0 };
        prev.qty += it.quantity;
        prev.revenueMinor += it.lineTotalMinor;
        itemStats.set(it.productName, prev);
      }
    }
    const topItems = Array.from(itemStats.values())
      .sort((a, b) => b.revenueMinor - a.revenueMinor)
      .slice(0, 5);

    // Payment method breakdown
    const payMap = new Map<string, number>();
    for (const o of filteredOrders) {
      for (const p of o.payments) {
        payMap.set(p.method, (payMap.get(p.method) || 0) + p.amountMinor);
      }
    }
    const paymentBreakdown = Array.from(payMap.entries()).map(([method, amountMinor]) => ({
      label: method.replace('_', ' '),
      amountMinor,
    }));

    // Order Channel Mix (Dine-In / Takeaway / Delivery)
    const channelStats = new Map<string, { count: number; amountMinor: number }>();
    for (const ch of ['DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const) {
      channelStats.set(ch, { count: 0, amountMinor: 0 });
    }
    for (const o of filteredOrders) {
      const prev = channelStats.get(o.orderType) || { count: 0, amountMinor: 0 };
      prev.count += 1;
      prev.amountMinor += o.totalMinor;
      channelStats.set(o.orderType, prev);
    }
    const channelBreakdown = Array.from(channelStats.entries()).map(([ch, val]) => ({
      label: ch === 'DINE_IN' ? 'Dine-In' : ch === 'TAKEAWAY' ? 'Takeaway' : 'Delivery',
      subLabel: `${val.count} orders`,
      amountMinor: val.amountMinor,
    }));

    // Hourly Order Volume (Today — 09:00 to 23:00 buckets in 2h intervals for compact legibility)
    const hourlyBuckets = [
      { label: '09–11', start: 9, end: 11, count: 0 },
      { label: '11–13', start: 11, end: 13, count: 0 },
      { label: '13–15', start: 13, end: 15, count: 0 },
      { label: '15–17', start: 15, end: 17, count: 0 },
      { label: '17–19', start: 17, end: 19, count: 0 },
      { label: '19–21', start: 19, end: 21, count: 0 },
      { label: '21–24', start: 21, end: 24, count: 0 },
    ];
    for (const o of todayOrders) {
      const hr = new Date(o.createdAt).getHours();
      const bucket = hourlyBuckets.find((b) => hr >= b.start && hr < b.end);
      if (bucket) bucket.count += 1;
    }
    const hourlyVolumeSeries = hourlyBuckets.map((b) => ({
      label: b.label,
      valueMinor: b.count,
    }));

    // Order status overview
    const statusCounts = {
      PENDING: orders.filter((o) => o.kitchenStatus === 'PENDING').length,
      PREPARING: orders.filter((o) => o.kitchenStatus === 'PREPARING').length,
      READY: orders.filter((o) => o.kitchenStatus === 'READY').length,
      SERVED: orders.filter((o) => o.kitchenStatus === 'SERVED').length,
      REFUND_VOID: orders.filter((o) => o.status === 'REFUNDED' || o.status === 'VOIDED').length,
    };

    return {
      todaySalesMinor,
      todayOrdersCount: todayOrders.length,
      monthlyRevenueMinor,
      totalCustomers: customers.length,
      avgOrderValueMinor,
      pendingOrdersCount,
      lowStockCount: lowStockIngredients.length,
      lowStockIngredients,
      grossProfitEstimateMinor,
      isVerifiedProfit,
      cogsCoveragePct,
      grossMarginPct,
      dailySeries: Array.from(dailyMap.entries()).map(([label, valueMinor]) => ({ label, valueMinor })),
      weeklySeries,
      monthlySeries: Array.from(monthlyMap.entries()).map(([label, valueMinor]) => ({ label, valueMinor })),
      topItems,
      paymentBreakdown,
      channelBreakdown,
      hourlyVolumeSeries,
      statusCounts,
    };
  }, [orders, customers, ingredients, dateRange, startOfToday, startOfWeek, startOfMonth]);

  const activeSeries =
    chartView === 'DAILY' ? metrics.dailySeries : chartView === 'WEEKLY' ? metrics.weeklySeries : metrics.monthlySeries;

  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Restaurant Owner Dashboard</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Live metrics computed from persisted orders &amp; inventory · {tenant?.name}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
            {(['TODAY', 'WEEK', 'MONTH', 'ALL'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setDateRange(r)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors ${
                  dateRange === r ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-600 dark:text-neutral-400'
                }`}
              >
                {r === 'TODAY' ? 'Today' : r === 'WEEK' ? '7 Days' : r === 'MONTH' ? '30 Days' : 'All'}
              </button>
            ))}
          </div>

          <Link
            to="/pos/counter"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Order
          </Link>
          <button
            type="button"
            onClick={() => void refreshData()}
            disabled={isLoading}
            className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            aria-label="Refresh metrics"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* First-Run Workspace Setup Checklist (Real Empty/New Workspaces) */}
      {showOnboardingChecklist && (
        <div className="p-5 rounded-xl border border-violet-200 dark:border-violet-800 bg-white dark:bg-neutral-900 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                First-Run Workspace Setup Checklist
              </div>
              <h2 className="font-display text-lg font-bold mt-0.5">
                Prepare {tenant?.name || 'Your Restaurant'} for Live Service
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Your Cloud Firestore workspace starts clean with zero preloaded revenue or customer records. Add your own dishes or optionally load a Bangladeshi starter menu below.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {products.length === 0 && user && ['OWNER', 'MANAGER'].includes(user.role) && (
                <button
                  type="button"
                  disabled={loadingStarterMenu}
                  onClick={() => void handleLoadStarterMenu()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-60 whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {loadingStarterMenu ? 'Loading Starter Menu...' : 'Load Bangladeshi Starter Menu'}
                </button>
              )}
              <button
                type="button"
                onClick={handleDismissChecklist}
                className="px-3 py-2 rounded-lg border border-neutral-200 dark:border-neutral-700 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
              >
                Hide Checklist
              </button>
            </div>
          </div>

          {starterMenuMsg && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200">
              {starterMenuMsg}
            </div>
          )}
          {starterMenuErr && (
            <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
              {starterMenuErr}
            </div>
          )}

          <div className="grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              {
                label: '1. Store Tax & Receipt',
                done: Boolean(tenant?.address && tenant?.receiptFooter),
                to: '/pos/profile',
                cta: 'Review Store Profile',
              },
              {
                label: '2. Menu & Recipe BOMs',
                done: products.length > 0 && hasLinkedRecipes,
                to: '/pos/menu',
                cta:
                  products.length > 0
                    ? hasLinkedRecipes
                      ? `${products.length} items · BOM ready`
                      : `${products.length} items (link recipes)`
                    : 'Add Menu Items',
              },
              {
                label: '3. Dining Floor Tables',
                done: tables.length > 0,
                to: '/pos/tables',
                cta: tables.length > 0 ? `${tables.length} tables active` : 'Configure Tables',
              },
              {
                label: '4. Team Staff Invites',
                done: staff.length > 1,
                to: '/pos/staff',
                cta: staff.length > 1 ? `${staff.length} team records` : 'Invite Staff',
              },
              {
                label: '5. First Live / Offline Order',
                done: orders.length > 0,
                to: '/pos/counter',
                cta: orders.length > 0 ? `${orders.length} orders synced` : 'Open POS Counter',
              },
            ].map((step) => (
              <Link
                key={step.label}
                to={step.to}
                className={`p-3 rounded-lg border transition-colors flex flex-col justify-between gap-2 ${
                  step.done
                    ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'border-neutral-200 dark:border-neutral-800 hover:border-violet-400'
                }`}
              >
                <div className="flex items-center gap-2 text-xs font-semibold">
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-neutral-400 shrink-0" />
                  )}
                  <span>{step.label}</span>
                </div>
                <div className="text-[11px] text-violet-700 dark:text-violet-400 font-medium">{step.cta} →</div>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* 8 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: "Today's Sales", value: formatBDT(metrics.todaySalesMinor), sub: `${metrics.todayOrdersCount} orders today` },
          { label: "Today's Orders", value: String(metrics.todayOrdersCount), sub: 'Dine-In, Takeaway & Delivery' },
          { label: 'Monthly Revenue', value: formatBDT(metrics.monthlyRevenueMinor), sub: 'Last 30 days valid orders' },
          { label: 'Total Customers', value: String(metrics.totalCustomers), sub: 'Active CRM profiles' },
          { label: 'Average Order Value', value: formatBDT(metrics.avgOrderValueMinor), sub: `Selected range (${dateRange.toLowerCase()})` },
          { label: 'Pending Orders', value: String(metrics.pendingOrdersCount), sub: 'Active in Kitchen Display' },
          {
            label: 'Inventory Alerts',
            value: String(metrics.lowStockCount),
            sub: metrics.lowStockCount > 0 ? 'Ingredients at/below min stock' : 'All stock levels healthy',
            alert: metrics.lowStockCount > 0,
          },
          {
            label: metrics.isVerifiedProfit ? 'Verified Gross Profit' : 'Gross Profit (Partial / Est.)',
            value: formatBDT(metrics.grossProfitEstimateMinor),
            sub:
              metrics.grossMarginPct !== null
                ? `${metrics.grossMarginPct}% margin · ${metrics.cogsCoveragePct}% verified COGS`
                : 'Net sales ex-VAT minus historical COGS',
          },
        ].map((card) => (
          <div
            key={card.label}
            className={`p-4 sm:p-5 rounded-xl border bg-white dark:bg-neutral-900 ${
              card.alert ? 'border-amber-400 dark:border-amber-700' : 'border-neutral-200 dark:border-neutral-800'
            }`}
          >
            <div className="text-xs text-neutral-500 dark:text-neutral-400">{card.label}</div>
            <div className="font-display text-xl sm:text-2xl font-bold font-mono tabular-nums mt-1.5">{card.value}</div>
            <div className={`text-[11px] mt-1 ${card.alert ? 'text-amber-700 dark:text-amber-400 font-medium' : 'text-neutral-500'}`}>
              {card.sub}
            </div>
          </div>
        ))}
      </div>

      {/* Revenue Charts & Top-Selling Items */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-semibold text-base">Revenue &amp; Sales Trend</h2>
              <p className="text-xs text-neutral-500">Calculated directly from recorded orders</p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 text-xs">
              {(['DAILY', 'WEEKLY', 'MONTHLY'] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setChartView(v)}
                  className={`px-2.5 py-1 rounded font-medium ${
                    chartView === v ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
                  }`}
                >
                  {v === 'DAILY' ? 'Daily' : v === 'WEEKLY' ? 'Weekly' : 'Monthly'}
                </button>
              ))}
            </div>
          </div>
          <RevenueBarChart data={activeSeries} height={210} />
        </div>

        <div className="lg:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base">Top-Selling Food Items</h2>
            <p className="text-xs text-neutral-500">By net item revenue in selected period</p>
          </div>
          <HorizontalBreakdown
            rows={metrics.topItems.map((it) => ({
              label: it.name,
              subLabel: `${it.qty} sold`,
              amountMinor: it.revenueMinor,
            }))}
            emptyLabel="No item sales recorded in selected range."
          />
        </div>
      </div>

      {/* Order Channel Mix + Hourly Volume */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base">Order Channel Mix</h2>
            <p className="text-xs text-neutral-500">Dine-In vs Takeaway vs Delivery in selected range</p>
          </div>
          <HorizontalBreakdown rows={metrics.channelBreakdown} emptyLabel="No channel activity recorded yet." />
        </div>

        <div className="lg:col-span-7 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div>
            <h2 className="font-display font-semibold text-base">Hourly Order Volume (Today)</h2>
            <p className="text-xs text-neutral-500">Peak dining traffic across 2-hour kitchen windows</p>
          </div>
          <RevenueBarChart data={metrics.hourlyVolumeSeries} height={175} formatMode="COUNT" />
        </div>
      </div>

      {/* Payment Breakdown + Order Status Overview + Low Stock */}
      <div className="grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <h2 className="font-display font-semibold text-base">Payment Method Breakdown</h2>
          <HorizontalBreakdown rows={metrics.paymentBreakdown} emptyLabel="No payment records yet." />
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base">Order Status Overview</h2>
            <Link to="/pos/kitchen" className="text-xs text-violet-700 dark:text-violet-400 hover:underline inline-flex items-center gap-1">
              <ChefHat className="w-3.5 h-3.5" /> Kitchen
            </Link>
          </div>
          <div className="space-y-2.5 text-sm">
            {[
              ['Pending', metrics.statusCounts.PENDING],
              ['Preparing', metrics.statusCounts.PREPARING],
              ['Ready to Serve', metrics.statusCounts.READY],
              ['Served / Delivered', metrics.statusCounts.SERVED],
              ['Refunded / Voided', metrics.statusCounts.REFUND_VOID],
            ].map(([label, count]) => (
              <div key={String(label)} className="flex items-center justify-between py-1.5 border-b border-neutral-100 dark:border-neutral-800 last:border-0">
                <span className="text-neutral-600 dark:text-neutral-300">{label}</span>
                <span className="font-mono tabular-nums font-semibold">{count}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-4 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display font-semibold text-base">Low-Stock Alerts</h2>
            <Link to="/pos/inventory" className="text-xs text-violet-700 dark:text-violet-400 hover:underline">
              Manage Stock
            </Link>
          </div>
          {metrics.lowStockIngredients.length === 0 ? (
            <p className="text-xs text-neutral-500 py-4">All tracked ingredients are above minimum threshold.</p>
          ) : (
            <div className="space-y-2.5">
              {metrics.lowStockIngredients.map((ing) => (
                <div key={ing.id} className="flex items-center justify-between p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                    <span className="font-medium truncate">{ing.name}</span>
                  </div>
                  <span className="font-mono tabular-nums text-amber-800 dark:text-amber-300 shrink-0 ml-2">
                    {ing.currentStock} / {ing.minStockLevel} {ing.unit}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
          <h2 className="font-display font-semibold text-base">Recent Transactions</h2>
          <Link to="/pos/counter" className="text-xs text-violet-700 dark:text-violet-400 hover:underline">
            View Full Order History
          </Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-500">
              <tr>
                <th className="py-3 px-4 font-medium">Order</th>
                <th className="py-3 px-4 font-medium">Type / Table</th>
                <th className="py-3 px-4 font-medium">Items</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium">Sync</th>
                <th className="py-3 px-4 font-medium text-right">Total</th>
                <th className="py-3 px-4 font-medium text-right">Print</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs sm:text-sm">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 px-4 text-center text-xs text-neutral-500">
                    No transactions recorded yet. Place your first order from the POS Counter.
                  </td>
                </tr>
              ) : (
                orders.slice(0, 8).map((o) => (
                  <tr key={o.clientUuid} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="py-3 px-4 font-mono font-semibold">{o.orderNumber}</td>
                    <td className="py-3 px-4 text-neutral-600 dark:text-neutral-300">
                      {o.orderType.replace('_', '-')}
                      {o.tableNumber ? ` · ${o.tableNumber}` : ''}
                    </td>
                    <td className="py-3 px-4 text-neutral-600 dark:text-neutral-300 truncate max-w-[220px]">
                      {o.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium">{o.status}</span> · <span className="text-xs text-neutral-500">{o.kitchenStatus}</span>
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{o.syncState}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold">{formatBDT(o.totalMinor)}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptMode('RECEIPT');
                            setReceiptOrder(o);
                          }}
                          className="inline-flex items-center gap-1 text-xs text-violet-700 dark:text-violet-400 hover:underline"
                        >
                          <Receipt className="w-3.5 h-3.5" /> Receipt
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setReceiptMode('KOT');
                            setReceiptOrder(o);
                          }}
                          className="text-xs text-neutral-600 dark:text-neutral-300 hover:underline font-mono"
                        >
                          KOT
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <ReceiptModal order={receiptOrder} tenant={tenant} initialMode={receiptMode} onClose={() => setReceiptOrder(null)} />
    </div>
  );
}
