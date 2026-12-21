import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChefHat,
  Info,
  Minus,
  Plus,
  RefreshCw,
  ShoppingCart,
  Trash2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BrandLogo } from '../../components/BrandLogo';
import { formatBDT } from '../../utils/money';
import {
  INITIAL_SAMPLE_KDS_TICKETS,
  SAMPLE_MENU_ITEMS,
  SAMPLE_OUTLET,
  type SampleWalkthroughOrder,
} from '../../data/sampleWalkthrough';

type WalkthroughStage = 'COUNTER' | 'KDS' | 'OFFLINE';

export function GuidedWalkthroughPage() {
  const [stage, setStage] = useState<WalkthroughStage>('COUNTER');
  const [cart, setCart] = useState<Record<string, number>>({
    sample_kacchi: 2,
    sample_borhani: 2,
  });
  const [orderType, setOrderType] = useState<'DINE_IN' | 'TAKEAWAY'>('DINE_IN');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'BKASH' | 'NAGAD' | 'CARD'>('CASH');
  const [simulatedOnline, setSimulatedOnline] = useState(true);
  const [sampleQueue, setSampleQueue] = useState<
    Array<{ id: string; orderNumber: string; totalMinor: number; method: string; synced: boolean }>
  >([]);
  const [kdsTickets, setKdsTickets] = useState<SampleWalkthroughOrder[]>(INITIAL_SAMPLE_KDS_TICKETS);
  const [bannerNote, setBannerNote] = useState<string>('');

  const cartLines = useMemo(() => {
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([id, qty]) => {
        const item = SAMPLE_MENU_ITEMS.find((m) => m.id === id);
        if (!item) return null;
        return {
          ...item,
          qty,
          lineMinor: item.priceMinor * qty,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cart]);

  const totals = useMemo(() => {
    const subtotalMinor = cartLines.reduce((sum, l) => sum + l.lineMinor, 0);
    const vatMinor = Math.round((subtotalMinor * SAMPLE_OUTLET.vatRateBps) / 10000);
    const serviceChargeMinor =
      orderType === 'DINE_IN'
        ? Math.round((subtotalMinor * SAMPLE_OUTLET.serviceChargeBps) / 10000)
        : 0;
    const totalMinor = subtotalMinor + vatMinor + serviceChargeMinor;
    return { subtotalMinor, vatMinor, serviceChargeMinor, totalMinor };
  }, [cartLines, orderType]);

  const adjustQty = (id: string, delta: number) => {
    setCart((prev) => {
      const next = Math.max(0, (prev[id] || 0) + delta);
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  };

  const handlePlaceSampleOrder = () => {
    if (cartLines.length === 0) return;
    const orderNum = `ORD-${2085 + sampleQueue.length}`;
    const newKds: SampleWalkthroughOrder = {
      id: `kds_preview_${Date.now()}`,
      orderNumber: orderNum,
      tableNumber: orderType === 'DINE_IN' ? 'T-06' : 'Takeaway',
      channel: orderType,
      kitchenStatus: 'PENDING',
      items: cartLines.map((l) => ({ name: l.name, qty: l.qty, lineMinor: l.lineMinor })),
      elapsedMinutes: 0,
    };
    setKdsTickets((prev) => [newKds, ...prev]);
    setSampleQueue((prev) => [
      {
        id: `q_${Date.now()}`,
        orderNumber: orderNum,
        totalMinor: totals.totalMinor,
        method: paymentMethod,
        synced: simulatedOnline,
      },
      ...prev,
    ]);
    setBannerNote(
      simulatedOnline
        ? `${orderNum} (${formatBDT(totals.totalMinor)}, ${paymentMethod} Manual Record) added to the sample Kitchen Display and marked for simulated sync.`
        : `${orderNum} (${formatBDT(totals.totalMinor)}) saved in this page's offline demonstration state.`
    );
    setCart({});
  };

  const advanceTicket = (id: string) => {
    const flow: Record<SampleWalkthroughOrder['kitchenStatus'], SampleWalkthroughOrder['kitchenStatus']> = {
      PENDING: 'PREPARING',
      PREPARING: 'READY',
      READY: 'SERVED',
      SERVED: 'SERVED',
    };
    setKdsTickets((prev) =>
      prev.map((t) => (t.id === id ? { ...t, kitchenStatus: flow[t.kitchenStatus] } : t))
    );
  };

  const flushSampleQueue = () => {
    setSimulatedOnline(true);
    setSampleQueue((prev) => prev.map((q) => ({ ...q, synced: true })));
    setBannerNote('All sample queue items have been marked as replayed in this demonstration.');
  };

  const unsyncedCount = sampleQueue.filter((q) => !q.synced).length;

  return (
    <div className="min-h-screen bg-[#FAF9F7] dark:bg-neutral-950 text-neutral-950 dark:text-neutral-100">
      <header className="sticky top-0 z-40 border-b border-neutral-200 dark:border-neutral-800 bg-[#FAF9F7]/95 dark:bg-neutral-950/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <Link to="/" className="shrink-0">
              <BrandLogo compact />
            </Link>
            <span className="hidden md:inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 px-2.5 py-1 rounded-md">
              <Info className="w-3.5 h-3.5 shrink-0" />
              Interactive Sample Preview — Illustrative POS Workflow
            </span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Link
              to="/"
              className="inline-flex items-center gap-1 text-xs font-medium text-neutral-600 dark:text-neutral-300 hover:text-neutral-950 dark:hover:text-white px-2.5 py-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Home
            </Link>
            <Link
              to="/demo#book-demo"
              className="hidden sm:inline-flex px-3.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
            >
              Book a Demo
            </Link>
            <Link
              to="/auth/register"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 whitespace-nowrap"
            >
              Start 14-Day Free Trial
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-6">
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-violet-700 dark:text-violet-400">
              BUGICHUGI POS · Developed by Bugichugi Studio · Interactive Sample Preview
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
              {SAMPLE_OUTLET.name}
            </h1>
            <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-400 max-w-2xl">
              This illustrative restaurant-style POS workflow demonstrates sample counter billing, kitchen order progression, and an offline queue. It uses sample data only and does not connect to a live business or production records.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulatedOnline((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                simulatedOnline
                  ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
              }`}
            >
              {simulatedOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {simulatedOnline ? 'Network: Online' : 'Network: Offline Simulated'}
            </button>

            <div className="inline-flex p-1 rounded-lg bg-neutral-200/70 dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800">
              {(
                [
                  { id: 'COUNTER', label: '1. POS Counter', icon: ShoppingCart },
                  { id: 'KDS', label: `2. Kitchen Display (${kdsTickets.length})`, icon: ChefHat },
                  { id: 'OFFLINE', label: `3. Offline Queue (${unsyncedCount})`, icon: WifiOff },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStage(tab.id)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                      stage === tab.id
                        ? 'bg-white dark:bg-neutral-800 text-neutral-950 dark:text-white shadow-sm'
                        : 'text-neutral-600 dark:text-neutral-400'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {bannerNote && (
          <div className="p-3.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              {bannerNote}
            </span>
            <button
              type="button"
              onClick={() => setBannerNote('')}
              className="text-[11px] font-semibold underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {stage === 'COUNTER' && (
          <div className="grid lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 grid sm:grid-cols-2 gap-3.5">
              {SAMPLE_MENU_ITEMS.map((item) => (
                <div
                  key={item.id}
                  className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] text-neutral-500">{item.category} · ~{item.prepMinutes}m prep</div>
                    <div className="font-display font-semibold text-base mt-0.5">{item.name}</div>
                    <div className="text-[11px] text-neutral-500 mt-1">{item.recipeNote}</div>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800">
                    <span className="font-mono font-bold text-sm text-violet-700 dark:text-violet-400">
                      {formatBDT(item.priceMinor)}
                    </span>
                    <button
                      type="button"
                      onClick={() => adjustQty(item.id, 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold hover:bg-neutral-800 dark:hover:bg-violet-700"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="lg:col-span-5 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="font-display font-bold text-base">Sample POS Order</h2>
                <div className="flex gap-1.5 text-xs">
                  {(['DINE_IN', 'TAKEAWAY'] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setOrderType(t)}
                      className={`px-2.5 py-1 rounded border font-semibold ${
                        orderType === t
                          ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                          : 'border-neutral-200 dark:border-neutral-700'
                      }`}
                    >
                      {t === 'DINE_IN' ? 'Dine-In (T-06)' : 'Takeaway'}
                    </button>
                  ))}
                </div>
              </div>

              {cartLines.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-500 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg">
                  Add sample items to test the example POS calculation flow.
                </div>
              ) : (
                <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                  {cartLines.map((line) => (
                    <div key={line.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-semibold truncate">{line.name}</div>
                        <div className="text-neutral-500 font-mono">{formatBDT(line.priceMinor)} each</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          aria-label={`Decrease ${line.name}`}
                          onClick={() => adjustQty(line.id, -1)}
                          className="p-1 rounded border border-neutral-200 dark:border-neutral-700"
                        >
                          {line.qty === 1 ? <Trash2 className="w-3 h-3" /> : <Minus className="w-3 h-3" />}
                        </button>
                        <span className="font-mono font-semibold w-4 text-center">{line.qty}</span>
                        <button
                          type="button"
                          aria-label={`Increase ${line.name}`}
                          onClick={() => adjustQty(line.id, 1)}
                          className="p-1 rounded border border-neutral-200 dark:border-neutral-700"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <span className="font-mono font-semibold w-16 text-right">{formatBDT(line.lineMinor)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="space-y-1.5 pt-3 border-t border-neutral-200 dark:border-neutral-800 text-xs">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>Subtotal</span>
                  <span className="font-mono">{formatBDT(totals.subtotalMinor)}</span>
                </div>
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>VAT (5%)</span>
                  <span className="font-mono">{formatBDT(totals.vatMinor)}</span>
                </div>
                <div className="flex justify-between text-neutral-600 dark:text-neutral-400">
                  <span>Service Charge ({orderType === 'DINE_IN' ? '5%' : '0%'})</span>
                  <span className="font-mono">{formatBDT(totals.serviceChargeMinor)}</span>
                </div>
                <div className="flex justify-between font-display font-bold text-base pt-2 border-t border-neutral-200 dark:border-neutral-800">
                  <span>Total Payable</span>
                  <span className="font-mono">{formatBDT(totals.totalMinor)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-neutral-500">
                  Sample payment method selection (no real payment is processed).
                </div>
                <div className="grid grid-cols-4 gap-1.5 text-xs">
                  {(['CASH', 'BKASH', 'NAGAD', 'CARD'] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setPaymentMethod(m)}
                      className={`py-1.5 rounded border font-semibold ${
                        paymentMethod === m
                          ? 'border-violet-600 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                          : 'border-neutral-200 dark:border-neutral-700'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                disabled={cartLines.length === 0}
                onClick={handlePlaceSampleOrder}
                className="w-full py-3 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-50"
              >
                {simulatedOnline ? 'Place Sample Order & Send to Kitchen Display' : 'Save Sample Order in Offline Demo Queue'}
              </button>
            </div>
          </div>
        )}

        {stage === 'KDS' && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {kdsTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-sm">
                      {ticket.orderNumber} · {ticket.tableNumber}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300">
                      {ticket.kitchenStatus}
                    </span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-neutral-700 dark:text-neutral-300">
                    {ticket.items.map((item) => (
                      <li key={item.name} className="flex justify-between">
                        <span>
                          {item.qty}× {item.name}
                        </span>
                        <span className="font-mono text-neutral-500">{formatBDT(item.lineMinor)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <button
                  type="button"
                  disabled={ticket.kitchenStatus === 'SERVED'}
                  onClick={() => advanceTicket(ticket.id)}
                  className="w-full py-2 rounded-lg bg-neutral-950 dark:bg-violet-600 text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-50"
                >
                  {ticket.kitchenStatus === 'PENDING'
                    ? 'Start Preparing'
                    : ticket.kitchenStatus === 'PREPARING'
                      ? 'Mark Ready for Pickup'
                      : ticket.kitchenStatus === 'READY'
                        ? 'Mark Served'
                        : 'Completed'}
                </button>
              </div>
            ))}
          </div>
        )}

        {stage === 'OFFLINE' && (
          <div className="p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display font-bold text-base">Illustrative Offline Queue</h2>
                <p className="text-xs text-neutral-500 mt-0.5">
                  Switch the simulated network offline, place a sample order, then replay the sample queue here. This is a demonstration, not a live sync operation.
                </p>
              </div>
              <button
                type="button"
                disabled={unsyncedCount === 0}
                onClick={flushSampleQueue}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reconnect &amp; Replay Queue ({unsyncedCount})
              </button>
            </div>

            {sampleQueue.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-500 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg">
                No sample orders placed yet in this preview session. Place one from the POS Counter tab to inspect queue states.
              </div>
            ) : (
              <div className="divide-y divide-neutral-200 dark:divide-neutral-800 text-xs">
                {sampleQueue.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-4">
                    <div>
                      <span className="font-mono font-semibold">{item.orderNumber}</span> · {item.method} (MANUAL_RECORDED)
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold">{formatBDT(item.totalMinor)}</span>
                      <span
                        className={`font-mono font-semibold ${
                          item.synced ? 'text-emerald-600' : 'text-amber-600'
                        }`}
                      >
                        {item.synced ? 'SYNCED' : 'PENDING_OFFLINE'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
