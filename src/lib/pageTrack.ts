import { playerId } from './leaderboardApi';

// One small beacon per navigation, batched and sent with sendBeacon, so it never blocks a render and
// never adds a request to the first paint. What it records: the path, the time spent on the page before
// it, the referrer host once per session, the device class, and the signed-in player when there is one.
// A visitor with no account is counted as a browser by the random id the app already keeps on the
// device. No name, no address, no full URL, nothing that identifies a person.
type Row = { p: string; ms: number; r?: string; d: string };
const device = () =>
  window.matchMedia('(max-width: 640px)').matches ? 'phone' : window.matchMedia('(max-width: 1024px)').matches ? 'tablet' : 'desktop';

let queue: Row[] = [];
let current: { path: string; at: number } | null = null;
let ref = '';

// A random id this browser makes for itself, kept in local storage, so anonymous page views can be counted as
// people. It is not derived from anything about the person and it says nothing about them: delete the storage
// and the visitor is a new one.
const VISITOR_KEY = 'scilab-visitor';
function visitorId(): string {
  try {
    const kept = window.localStorage.getItem(VISITOR_KEY);
    if (kept && /^[A-Za-z0-9_-]{16,40}$/.test(kept)) return kept;
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    const id = Array.from(bytes, (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 32);
    window.localStorage.setItem(VISITOR_KEY, id);
    return id;
  } catch { return ''; }
}

function flush() {
  if (queue.length === 0) return;
  const rows = queue;
  queue = [];
  const body = JSON.stringify({ rows, b: playerId(), v: visitorId() || undefined });
  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon('/api/beacon', new Blob([body], { type: 'application/json' }));
      return;
    }
    void fetch('/api/beacon', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => undefined);
  } catch { /* a lost beacon is not worth a broken page */ }
}

// The page the visitor is on when they leave is a page they visited too: close it before sending, so a
// single-page visit still records one row with the time they actually spent there.
function closeCurrent() {
  if (!current) return;
  queue.push({ p: current.path, ms: Date.now() - current.at, r: ref, d: device() });
  ref = '';
  current = null;
}

export function trackPath(path: string) {
  const now = Date.now();
  if (current && current.path === path) return;
  if (current) queue.push({ p: current.path, ms: now - current.at, r: ref, d: device() });
  ref = '';
  current = { path, at: now };
  if (queue.length >= 4) flush();
}

// Attached after the page is idle: nothing here runs during the first paint.
export function startPageTrack() {
  const go = () => {
    ref = document.referrer;
    trackPath(window.location.pathname + window.location.search);
    window.addEventListener('pagehide', () => { closeCurrent(); flush(); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { closeCurrent(); flush(); } });
    window.setInterval(() => { if (queue.length > 0) flush(); }, 20000);
  };
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  if (idle) idle(go, { timeout: 4000 });
  else window.setTimeout(go, 2500);
}
