// Whether the site is in maintenance right now, asked of the server rather than assumed. A call that fails
// answers null, and null is never treated as maintenance: a network blip must not become a fake outage for
// every student. The server also decides whether this visitor is staff and may pass through, so the screen
// cannot be switched off from the browser by someone who is not staff.
export const DEFAULT_MAINTENANCE_AR = 'التطبيق في وقت صيانة قصير. جرّب تاني بعد شوية.';

export type AppState = { enabled: boolean; messageAr: string; exempt: boolean };

export async function fetchAppState(timeoutMs = 5000): Promise<AppState | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch('/api/app/state', { signal: ctl.signal, cache: 'no-store', credentials: 'same-origin' });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null) as { maintenance?: { enabled?: unknown; messageAr?: unknown }; exempt?: unknown } | null;
    const m = body?.maintenance;
    if (!m || typeof m.enabled !== 'boolean') return null;
    const messageAr = typeof m.messageAr === 'string' && m.messageAr.trim() ? m.messageAr.trim() : DEFAULT_MAINTENANCE_AR;
    return { enabled: m.enabled === true, messageAr, exempt: body?.exempt === true };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
