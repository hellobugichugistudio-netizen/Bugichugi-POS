import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clock,
  ChefHat,
  CheckCircle2,
  Flame,
  AlertCircle,
  RefreshCw,
  X,
  RotateCcw,
  Printer,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { ReceiptModal } from '../../components/ui/ReceiptModal';
import type { KitchenStatus, OrderType, PosOrder } from '../../types/domain';

function playChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.26);
  } catch {
    // Ignore autoplay/WebAudio restrictions
  }
}

export function KitchenDisplayPage() {
  const { tenant, orders, updateKitchenStatus, refreshData, isLoading } = usePos();
  const [showCompleted, setShowCompleted] = useState(false);
  const [channelFilter, setChannelFilter] = useState<'ALL' | OrderType>('ALL');
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [kotOrder, setKotOrder] = useState<PosOrder | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  const allActiveOrders = useMemo(
    () =>
      orders.filter(
        (o) =>
          o.status !== 'VOIDED' &&
          o.status !== 'REFUNDED' &&
          o.kitchenStatus !== 'SERVED' &&
          o.kitchenStatus !== 'CANCELLED'
      ),
    [orders]
  );

  const pendingCount = useMemo(
    () => allActiveOrders.filter((o) => o.kitchenStatus === 'PENDING').length,
    [allActiveOrders]
  );
  const prevPendingRef = useRef(pendingCount);
  useEffect(() => {
    if (soundEnabled && pendingCount > prevPendingRef.current) {
      playChime();
    }
    prevPendingRef.current = pendingCount;
  }, [pendingCount, soundEnabled]);

  const activeOrders = useMemo(
    () =>
      allActiveOrders
        .filter((o) => (channelFilter === 'ALL' ? true : o.orderType === channelFilter))
        .filter((o) => (priorityOnly ? o.priority === 'HIGH' : true)),
    [allActiveOrders, channelFilter, priorityOnly]
  );

  const completedOrders = useMemo(
    () =>
      orders
        .filter((o) => o.kitchenStatus === 'SERVED')
        .filter((o) => (channelFilter === 'ALL' ? true : o.orderType === channelFilter))
        .slice(0, 15),
    [orders, channelFilter]
  );

  // Batch prep item aggregator across PENDING + PREPARING tickets
  const prepSummary = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of activeOrders) {
      if (o.kitchenStatus !== 'PENDING' && o.kitchenStatus !== 'PREPARING') continue;
      for (const it of o.items) {
        const key =
          it.variationName && it.variationName !== 'Standard'
            ? `${it.productName} (${it.variationName})`
            : it.productName;
        map.set(key, (map.get(key) || 0) + it.quantity);
      }
    }
    return Array.from(map.entries())
      .map(([name, qty]) => ({ name, qty }))
      .sort((a, b) => b.qty - a.qty)
      .slice(0, 10);
  }, [activeOrders]);

  const columns: Array<{
    status: KitchenStatus;
    title: string;
    nextLabel?: string;
    nextStatus?: KitchenStatus;
    prevStatus?: KitchenStatus;
  }> = [
    { status: 'PENDING', title: 'Incoming / Pending', nextLabel: 'Start Preparing', nextStatus: 'PREPARING' },
    {
      status: 'PREPARING',
      title: 'Preparing in Kitchen',
      nextLabel: 'Mark Ready',
      nextStatus: 'READY',
      prevStatus: 'PENDING',
    },
    {
      status: 'READY',
      title: 'Ready to Serve / Deliver',
      nextLabel: 'Mark Served / Delivered',
      nextStatus: 'SERVED',
      prevStatus: 'PREPARING',
    },
  ];

  const getElapsedMinutesNum = (iso: string) =>
    Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 60000));

  const handleAdvanceStatus = async (orderId: string, nextStatus: KitchenStatus) => {
    if (updatingId) return;
    setErrorMsg('');
    setUpdatingId(orderId);
    try {
      await updateKitchenStatus(orderId, nextStatus);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update kitchen ticket status.');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5 max-w-[1440px] mx-auto">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight flex items-center gap-2">
            <ChefHat className="w-6 h-6 text-violet-600" />
            Kitchen Display System (KDS)
          </h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Live workflow: Pending → Preparing → Ready → Served ·{' '}
            <span className="font-mono tabular-nums font-semibold">{activeOrders.length}</span> active tickets
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
            {(['ALL', 'DINE_IN', 'TAKEAWAY', 'DELIVERY'] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setChannelFilter(ch)}
                className={`px-2.5 py-1.5 rounded-md text-xs font-medium ${
                  channelFilter === ch
                    ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm'
                    : 'text-neutral-500'
                }`}
              >
                {ch === 'ALL' ? 'All' : ch.replace('_', '-')}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setPriorityOnly((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
              priorityOnly
                ? 'border-red-500 bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Flame className="w-3.5 h-3.5" /> Rush Only
          </button>

          <button
            type="button"
            onClick={() => setSoundEnabled((v) => !v)}
            aria-label="Toggle kitchen chime"
            className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-medium ${
              soundEnabled
                ? 'border-violet-500 bg-violet-50 dark:bg-violet-950/40 text-violet-700 dark:text-violet-300'
                : 'border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {soundEnabled ? 'Chime On' : 'Chime Off'}
          </button>

          <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700">
            <button
              type="button"
              onClick={() => setShowCompleted(false)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                !showCompleted ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
              }`}
            >
              Active ({activeOrders.length})
            </button>
            <button
              type="button"
              onClick={() => setShowCompleted(true)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                showCompleted ? 'bg-white dark:bg-neutral-950 text-neutral-950 dark:text-white shadow-sm' : 'text-neutral-500'
              }`}
            >
              Completed ({completedOrders.length})
            </button>
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => void refreshData()}
            aria-label="Refresh kitchen queue"
            className="p-2 rounded-lg border border-neutral-200 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {!showCompleted && prepSummary.length > 0 && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
          <span className="font-display font-semibold text-neutral-700 dark:text-neutral-200">
            All-Day Prep Totals:
          </span>
          {prepSummary.map((item) => (
            <span key={item.name} className="font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
              <strong className="text-violet-700 dark:text-violet-400">{item.qty}×</strong> {item.name}
            </span>
          ))}
        </div>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 text-xs flex items-center justify-between">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg('')}>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {!showCompleted ? (
        <div className="grid lg:grid-cols-3 gap-5 items-start">
          {columns.map((col) => {
            const colOrders = activeOrders.filter((o) => o.kitchenStatus === col.status);
            return (
              <div key={col.status} className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
                <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                  <span className="font-display font-semibold text-sm">{col.title}</span>
                  <span className="font-mono tabular-nums text-xs font-bold text-violet-700 dark:text-violet-400">
                    {colOrders.length}
                  </span>
                </div>

                <div className="p-3 space-y-3 min-h-[260px]">
                  {colOrders.length === 0 ? (
                    <div className="py-12 text-center text-xs text-neutral-500">No tickets in {col.status.toLowerCase()}.</div>
                  ) : (
                    colOrders.map((ord) => {
                      const elapsedMins = getElapsedMinutesNum(ord.createdAt);
                      const isOverdue = elapsedMins >= 25;
                      const isAging = elapsedMins >= 15 && elapsedMins < 25;
                      const cardTone =
                        ord.priority === 'HIGH' || isOverdue
                          ? 'border-red-400 dark:border-red-800 bg-red-50/40 dark:bg-red-950/20'
                          : isAging
                            ? 'border-amber-400 dark:border-amber-700 bg-amber-50/35 dark:bg-amber-950/20'
                            : 'border-neutral-200 dark:border-neutral-800 bg-[#FAF9F7] dark:bg-neutral-950';

                      return (
                        <div key={ord.clientUuid} className={`p-4 rounded-xl border space-y-3 ${cardTone}`}>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-mono font-bold text-sm">{ord.orderNumber}</span>
                                {ord.priority === 'HIGH' && (
                                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
                                    <Flame className="w-3 h-3" /> Priority
                                  </span>
                                )}
                              </div>
                              <div className="text-xs text-neutral-500 mt-0.5">
                                {ord.orderType.replace('_', '-')}
                                {ord.tableNumber ? ` · Table ${ord.tableNumber}` : ''}
                                {ord.guestCount > 0 ? ` · ${ord.guestCount}G` : ''}
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`inline-flex items-center gap-1 text-[11px] font-mono tabular-nums ${
                                  isOverdue
                                    ? 'text-red-600 font-bold'
                                    : isAging
                                      ? 'text-amber-700 dark:text-amber-400 font-semibold'
                                      : 'text-neutral-500'
                                }`}
                              >
                                <Clock className="w-3 h-3" />
                                {elapsedMins}m ago
                              </span>
                              <button
                                type="button"
                                onClick={() => setKotOrder(ord)}
                                aria-label={`Print KOT for ${ord.orderNumber}`}
                                title="Print KOT"
                                className="p-1 rounded border border-neutral-200 dark:border-neutral-700 text-neutral-500 hover:text-neutral-950 dark:hover:text-white"
                              >
                                <Printer className="w-3 h-3" />
                              </button>
                            </div>
                          </div>

                          <div className="space-y-1.5 border-y border-neutral-200 dark:border-neutral-800 py-2.5 text-xs">
                            {ord.items.map((it) => (
                              <div key={it.id} className="space-y-0.5">
                                <div className="flex justify-between font-medium">
                                  <span>
                                    <strong className="font-mono tabular-nums">{it.quantity}x</strong> {it.productName}
                                    {it.variationName && it.variationName !== 'Standard' ? ` (${it.variationName})` : ''}
                                  </span>
                                </div>
                                {it.addonNames.length > 0 && <div className="text-[11px] text-neutral-500 pl-4">+ {it.addonNames.join(', ')}</div>}
                                {it.notes && <div className="text-[11px] text-violet-700 dark:text-violet-400 pl-4">Note: {it.notes}</div>}
                              </div>
                            ))}
                          </div>

                          {ord.notes && (
                            <div className="text-xs p-2 rounded bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-200">
                              Order Note: {ord.notes}
                            </div>
                          )}

                          <div className="flex items-center gap-2">
                            {col.prevStatus && (
                              <button
                                type="button"
                                disabled={updatingId === ord.id}
                                onClick={() => void handleAdvanceStatus(ord.id, col.prevStatus!)}
                                title={`Recall to ${col.prevStatus}`}
                                className="px-2.5 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-50"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {col.nextStatus && (
                              <button
                                type="button"
                                disabled={updatingId === ord.id}
                                onClick={() => void handleAdvanceStatus(ord.id, col.nextStatus!)}
                                className="flex-1 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 transition-colors disabled:opacity-50"
                              >
                                {updatingId === ord.id ? 'Updating...' : col.nextLabel}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : completedOrders.length === 0 ? (
        <div className="p-10 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-center text-xs text-neutral-500">
          No completed kitchen tickets yet.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {completedOrders.map((ord) => (
            <div key={ord.clientUuid} className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-mono font-bold text-sm">{ord.orderNumber}</span>
                <span className="inline-flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Served
                </span>
              </div>
              <div className="text-xs text-neutral-500">
                {ord.orderType.replace('_', '-')} {ord.tableNumber ? `· ${ord.tableNumber}` : ''} · {new Date(ord.updatedAt).toLocaleTimeString()}
              </div>
              <div className="text-xs text-neutral-700 dark:text-neutral-300">
                {ord.items.map((i) => `${i.quantity}x ${i.productName}`).join(', ')}
              </div>
              <div className="flex items-center justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800">
                <button
                  type="button"
                  onClick={() => setKotOrder(ord)}
                  className="inline-flex items-center gap-1 text-xs text-neutral-600 dark:text-neutral-300 hover:underline"
                >
                  <Printer className="w-3.5 h-3.5" /> Print KOT
                </button>
                <button
                  type="button"
                  disabled={updatingId === ord.id}
                  onClick={() => void handleAdvanceStatus(ord.id, 'READY')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-violet-700 dark:text-violet-400 hover:underline disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> Recall to Ready
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ReceiptModal
        order={kotOrder}
        tenant={tenant}
        initialMode="KOT"
        onClose={() => setKotOrder(null)}
      />
    </div>
  );
}
