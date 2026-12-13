export interface TelemetryEvent {
  id: string;
  ts: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  scope: 'SYNC' | 'SETTLEMENT' | 'CATALOG' | 'UI';
  message: string;
  context?: Record<string, string | number | boolean>;
}

const STORAGE_KEY = 'bugichugi_pos_diagnostics_v1';
const MAX_EVENTS = 50;

function sanitizeContext(ctx?: Record<string, unknown>): Record<string, string | number | boolean> | undefined {
  if (!ctx) return undefined;
  const out: Record<string, string | number | boolean> = {};
  for (const [k, v] of Object.entries(ctx)) {
    if (/token|secret|password|key|email|phone/i.test(k)) continue;
    if (typeof v === 'string') out[k] = v.slice(0, 140);
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function getDiagnosticsEvents(): TelemetryEvent[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TelemetryEvent[]) : [];
  } catch {
    return [];
  }
}

export function recordDiagnosticsEvent(
  level: TelemetryEvent['level'],
  scope: TelemetryEvent['scope'],
  message: string,
  context?: Record<string, unknown>
): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getDiagnosticsEvents();
    const entry: TelemetryEvent = {
      id: `diag_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      ts: new Date().toISOString(),
      level,
      scope,
      message: String(message || '').slice(0, 240),
      context: sanitizeContext(context),
    };
    const next = [entry, ...existing].slice(0, MAX_EVENTS);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function clearDiagnosticsEvents(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}
