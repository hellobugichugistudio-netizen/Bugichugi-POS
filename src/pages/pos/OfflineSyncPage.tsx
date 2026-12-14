import { useState } from 'react';
import { RefreshCw, Wifi, WifiOff, Database, CheckCircle2, AlertCircle, X, AlertTriangle, Download } from 'lucide-react';
import { usePos } from '../../context/PosContext';
import { useAuth } from '../../context/AuthContext';
import { getDiagnosticsEvents } from '../../services/clientTelemetry';

export function OfflineSyncPage() {
  const { backendConnected } = useAuth();
  const {
    products,
    categories,
    tables,
    ingredients,
    syncQueue,
    browserOnline,
    simulateOffline,
    setSimulateOffline,
    isEffectivelyOnline,
    isSyncing,
    lastSyncedAt,
    catalogCachedAt,
    syncNow,
    retrySyncItem,
  } = usePos();
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const pendingCount = syncQueue.filter((q) => q.status === 'PENDING' || q.status === 'SYNCING').length;
  const failedCount = syncQueue.filter((q) => q.status === 'FAILED').length;
  const catalogAgeHours = catalogCachedAt
    ? Math.max(0, Math.round((Date.now() - Date.parse(catalogCachedAt)) / 3600000))
    : null;
  const isCatalogStale = catalogAgeHours !== null && catalogAgeHours >= 24;

  const handleSyncNow = async () => {
    setSyncFeedback(null);
    try {
      const res = await syncNow();
      setSyncFeedback({
        type: res.failed > 0 ? 'err' : 'ok',
        text:
          res.failed > 0
            ? `Synchronization finished with ${res.synced} synced and ${res.failed} failed item(s). Review errors below.`
            : `Synchronization pass completed (${res.synced} item(s) synced to Cloud Firestore).`,
      });
    } catch (err) {
      setSyncFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to synchronize pending queue items.',
      });
    }
  };

  const handleRetryItem = async (clientUuid: string) => {
    setSyncFeedback(null);
    try {
      await retrySyncItem(clientUuid);
      setSyncFeedback({ type: 'ok', text: `Retry pass finished for transaction ${clientUuid}.` });
    } catch (err) {
      setSyncFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : `Retry failed for transaction ${clientUuid}.`,
      });
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight">Offline-First POS Engine (IndexedDB)</h1>
          <p className="text-xs text-neutral-500 mt-0.5">
            Persistent browser storage with UUID idempotency keys · Active sync target:{' '}
            <strong className="text-neutral-800 dark:text-neutral-200">
              Cloud Firestore
            </strong>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSimulateOffline(!simulateOffline)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border text-xs font-semibold ${
              simulateOffline
                ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                : 'border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <WifiOff className="w-3.5 h-3.5" />
            {simulateOffline ? 'Disable Simulate Offline' : 'Simulate Offline Mode'}
          </button>

          <button
            type="button"
            onClick={() => {
              const payload = {
                exportedAt: new Date().toISOString(),
                catalogCachedAt,
                lastSyncedAt,
                pendingCount,
                failedCount,
                events: getDiagnosticsEvents(),
              };
              const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `bugichugi-sync-diagnostics-${new Date().toISOString().slice(0, 10)}.json`;
              a.click();
              URL.revokeObjectURL(url);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 text-xs font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800"
          >
            <Download className="w-3.5 h-3.5" />
            Export Diagnostics
          </button>

          <button
            type="button"
            disabled={!isEffectivelyOnline || isSyncing}
            onClick={() => void handleSyncNow()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-violet-600 text-white text-xs font-semibold hover:bg-violet-700 disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'Syncing...' : 'Sync Now'}
          </button>
        </div>
      </div>

      {syncFeedback && (
        <div
          className={`p-3 rounded-lg text-xs flex items-center justify-between border ${
            syncFeedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900 text-red-700 dark:text-red-300'
          }`}
        >
          <span className="inline-flex items-center gap-2">
            {syncFeedback.type === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
            {syncFeedback.text}
          </span>
          <button type="button" onClick={() => setSyncFeedback(null)} aria-label="Dismiss sync notification"><X className="w-3.5 h-3.5" /></button>
        </div>
      )}

      {!backendConnected && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200">
          Cloud Firestore is currently unreachable, so transactions stay safely queued as local-only records in IndexedDB without simulating fake cloud sync.
        </div>
      )}

      {isCatalogStale && (
        <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
          <span>
            Cached menu &amp; recipe snapshot is {catalogAgeHours} hours old. Reconnect and refresh when convenient so offline orders use current prices and stock costs.
          </span>
        </div>
      )}

      <div className="grid sm:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-xs text-neutral-500">Connectivity &amp; Target</div>
          <div className="font-display font-bold text-base mt-1 flex items-center gap-1.5">
            {isEffectivelyOnline ? <Wifi className="w-4 h-4 text-emerald-600" /> : <WifiOff className="w-4 h-4 text-amber-600" />}
            {isEffectivelyOnline
              ? 'Cloud Online'
              : simulateOffline
                ? 'Simulated Offline'
                : !browserOnline
                  ? 'Browser Offline'
                  : 'Cloud Unreachable'}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {lastSyncedAt ? `Last sync: ${new Date(lastSyncedAt).toLocaleTimeString()}` : 'Not yet synced this session'}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-xs text-neutral-500">IndexedDB Cache</div>
          <div className="font-display font-bold text-base mt-1 font-mono flex items-center gap-1.5">
            <Database className="w-4 h-4 text-violet-600" />
            {products.length} items
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">
            {categories.length} cats · {tables.length} tables · {ingredients.length} ingredients
            {catalogCachedAt ? ` · Cached ${new Date(catalogCachedAt).toLocaleTimeString()}` : ''}
          </div>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-xs text-neutral-500">Pending Queue</div>
          <div className="font-display font-bold text-xl font-mono tabular-nums mt-1">{pendingCount}</div>
          <div className="text-[11px] text-neutral-500 mt-1">Persisted across page reloads</div>
        </div>

        <div className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
          <div className="text-xs text-neutral-500">Failed / Retry</div>
          <div className={`font-display font-bold text-xl font-mono tabular-nums mt-1 ${failedCount > 0 ? 'text-red-600' : ''}`}>
            {failedCount}
          </div>
          <div className="text-[11px] text-neutral-500 mt-1">Protected by Firestore idempotency</div>
        </div>
      </div>

      <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 dark:border-neutral-800 font-display font-semibold text-sm">
          Persistent Sync Queue
        </div>
        {syncQueue.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500 space-y-2">
            <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
            <div>All offline transactions have been confirmed and synchronized with Cloud Firestore.</div>
          </div>
        ) : (
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {syncQueue.map((item) => (
              <div key={item.clientUuid} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 font-mono font-semibold">
                    {item.status === 'FAILED' && <AlertCircle className="w-3.5 h-3.5 text-red-600" />}
                    <span>{item.type}</span>
                    <span className="text-neutral-400">·</span>
                    <span className="text-neutral-500">{item.clientUuid}</span>
                  </div>
                  <div className="text-neutral-500">
                    Status: <strong>{item.status}</strong> · Retries: {item.retryCount} · Created: {new Date(item.createdAt).toLocaleString()}
                  </div>
                  {item.lastError && <div className="text-red-600">{item.lastError}</div>}
                </div>
                {(item.status === 'PENDING' || item.status === 'FAILED') && (
                  <button
                    type="button"
                    disabled={!isEffectivelyOnline || isSyncing}
                    onClick={() => void handleRetryItem(item.clientUuid)}
                    className="px-3 py-1.5 rounded-lg border border-neutral-300 dark:border-neutral-700 font-semibold hover:bg-neutral-100 dark:hover:bg-neutral-800 disabled:opacity-40 self-start sm:self-auto"
                  >
                    Retry Sync
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
