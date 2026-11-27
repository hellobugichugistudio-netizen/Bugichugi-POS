export function isFirestoreTransientNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const code = 'code' in err ? String((err as { code?: unknown }).code || '').toLowerCase() : '';
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  if (code.includes('permission-denied') || code.includes('unauthenticated')) {
    return false;
  }
  if (code.includes('unavailable') || code.includes('deadline-exceeded') || code.includes('aborted')) {
    return true;
  }
  return (
    msg.includes('client is offline') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('unavailable') ||
    msg.includes('timeout')
  );
}
