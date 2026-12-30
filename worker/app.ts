import type { Env } from './types';
import { authorize, staffIdentity } from './admin';
import { sessionPlayer } from './session';
import { staffRole } from './names';

// The Android app, served from one stable URL forever. The file at /app/mijharak.apk is replaced on every
// release, and everything the page and the app read about it comes from one generated record,
// /app/version.json, whose size and sha256 are computed from that exact file at build time. So the version
// the page prints, the version /api/app/version returns and the bytes at the download URL cannot disagree.
const APK_PATH = '/app/mijharak.apk';
const VERSION_PATH = '/app/version.json';

type Release = {
  versionCode: number; versionName: string; publishedAt: string; notesAr: string;
  url: string; published: boolean; sha256: string | null; size: number | null;
};

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });

async function asset(env: Env, path: string, origin: string): Promise<Response | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, origin).toString()));
    return res.ok ? res : null;
  } catch { return null; }
}

async function release(env: Env, origin: string): Promise<Release | null> {
  const res = await asset(env, VERSION_PATH, origin);
  if (!res) return null;
  try { return JSON.parse(await res.text()) as Release; } catch { return null; }
}

export const DEFAULT_MAINTENANCE_AR = 'التطبيق في وقت صيانة قصير. جرّب تاني بعد شوية.';

// Maintenance mode. One row in kv, read by the app on launch and on resume without a session, and flipped
// from the panel. Staff pass through, so the switch can never lock out the account that turns it off.
async function maintenanceState(env: Env): Promise<{ enabled: boolean; messageAr: string }> {
  try {
    const row = await env.DB!.prepare("SELECT v FROM kv WHERE k = 'maintenance'").bind().first<{ v: string }>();
    if (!row?.v) return { enabled: false, messageAr: DEFAULT_MAINTENANCE_AR };
    const parsed = JSON.parse(row.v) as { enabled?: boolean; messageAr?: string };
    return { enabled: parsed.enabled === true, messageAr: parsed.messageAr || DEFAULT_MAINTENANCE_AR };
  } catch {
    // A failed read is not an outage: the app must never turn a network blip into a maintenance screen.
    return { enabled: false, messageAr: DEFAULT_MAINTENANCE_AR };
  }
}

// The switch, for every API route rather than only for the screen. One kv read serves a five-second window
// per isolate, so the cost is one cheap read every few seconds instead of one per request, and turning the
// switch on takes effect within seconds. Only while it is on is a session looked up at all.
let gateCache: { at: number; enabled: boolean; messageAr: string } | null = null;
// Its own short life, deliberately separate from the content caches (a specimen list keeps 60 seconds at the
// edge, a specimen a week): the switch must reach a phone in seconds, and nothing else here shares its clock.
const MAINTENANCE_TTL_MS = 5000;

async function maintenanceCached(env: Env, now: number): Promise<{ enabled: boolean; messageAr: string }> {
  if (gateCache && now - gateCache.at < MAINTENANCE_TTL_MS) return gateCache;
  const state = await maintenanceState(env);
  gateCache = { at: now, ...state };
  return state;
}

// Routes that must keep answering while the site is in maintenance: the state call the app asks for, the
// switch itself and the whole panel, the sign-in routes that mint a session, and the app's own version and
// code redemption. Everything else answers 503 with a body the app recognises, so a student's app shows the
// maintenance screen instead of a generic failure. Staff are read from the session, never from the client.
export async function maintenanceGate(request: Request, env: Env, url: URL, now = Date.now()): Promise<Response | null> {
  const path = url.pathname;
  if (path === '/api/app/state' || path === '/api/app/version' || path === '/api/app/code' || path === '/api/app/redeem') return null;
  if (path.startsWith('/api/admin/') || path.startsWith('/api/google/') || path.startsWith('/api/ms/')) return null;
  if (!env.DB) return null;
  const state = await maintenanceCached(env, now);
  if (!state.enabled) return null;
  try {
    const player = await sessionPlayer(request, env.DB);
    if (player && (await staffRole(env.DB, player)) !== 'student') return null;
  } catch { /* a failed lookup is not a reason to lock anybody out of an answer */ }
  const blocked = json({ error: 'maintenance', messageAr: state.messageAr }, 503);
  // No cache anywhere may keep a maintenance answer: not the browser, not an intermediary.
  blocked.headers.set('cdn-cache-control', 'no-store');
  return blocked;
}

export async function handleApp(request: Request, env: Env, url: URL): Promise<Response> {
  // GET /api/app/state: public and unauthenticated, so the app can ask on launch and on resume. The session
  // is read only when it happens to be there, and only to answer one question the client must not be able
  // to answer for itself: is this visitor staff, and so allowed through the maintenance screen. A student
  // cannot claim it, because the server decides it from the cookie and the rank table.
  if (url.pathname === '/api/app/state' && request.method === 'GET') {
    if (!env.DB) return json({ maintenance: { enabled: false, messageAr: DEFAULT_MAINTENANCE_AR }, exempt: false });
    const maintenance = await maintenanceState(env);
    let exempt = false;
    if (maintenance.enabled) {
      // The panel's own key counts as staff here: the switch lives behind it, and a browser that has the key
      // but has lost its session cookie must not be shown the maintenance screen it cannot dismiss.
      const key = (request.headers.get('x-admin-key') ?? '').trim();
      if (key && env.ADMIN_KEY && key.length >= 8 && key === env.ADMIN_KEY) exempt = true;
      try {
        const player = exempt ? null : await sessionPlayer(request, env.DB);
        if (player) {
          const role = await staffRole(env.DB, player);
          exempt = role === 'owner' || role === 'doctor' || role === 'uni_admin';
        }
      } catch { exempt = false; }
    }
    return json({ maintenance, exempt }, 200, 'no-store, max-age=0');
  }

  // POST /api/admin/maintenance {enabled, messageAr?}: the switch itself, same gate as the panel.
  if (url.pathname === '/api/admin/maintenance' && request.method === 'POST') {
    if (!env.DB) return json({ error: 'no_database' }, 503);
    const denied = await authorize(request, env.DB, env.ADMIN_KEY, Date.now());
    if (denied) return denied;
    const body = await request.json().catch(() => null) as { enabled?: unknown; messageAr?: unknown } | null;
    if (typeof body?.enabled !== 'boolean') return json({ error: 'bad_request' }, 400);
    const messageAr = typeof body?.messageAr === 'string' && body.messageAr.trim() ? body.messageAr.trim().slice(0, 300) : DEFAULT_MAINTENANCE_AR;
    await env.DB.prepare('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)').run();
    await env.DB.prepare("INSERT INTO kv (k, v) VALUES ('maintenance', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v")
      .bind(JSON.stringify({ enabled: body.enabled, messageAr, at: Date.now(), by: await staffIdentity(request, env.DB, Date.now()) })).run();
    return json({ ok: true, maintenance: { enabled: body.enabled, messageAr } });
  }

  // GET /api/app/version: what the app checks on open, and what the download page prints.
  if (url.pathname === '/api/app/version') {
    const v = await release(env, url.origin);
    if (!v) return json({ error: 'not_built' }, 503);
    // Never cached at the edge: this is the answer a phone acts on when it opens, and a publish must be
    // visible in seconds. Five minutes of stale version is how a real bug gets mistaken for a cache, or a
    // cache for a bug. The download itself keeps its own caching - that file is immutable and hash-checked.
    return json({ ...v, url: new URL(APK_PATH, url.origin).toString() }, 200, 'public, max-age=0, s-maxage=0, must-revalidate');
  }

  // GET /app/mijharak.apk: the download itself, at a URL that never changes.
  if (url.pathname === APK_PATH) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method_not_allowed' }, 405);
    const v = await release(env, url.origin);
    if (!v) return json({ error: 'not_published' }, 503);
    if (!v.published) return json({ error: 'not_published' }, 503);
    const file = await asset(env, APK_PATH, url.origin);
    if (!file) return json({ error: 'not_published' }, 503);
    const headers = new Headers();
    // A browser must download this, not try to render it, and the name it saves carries the version.
    headers.set('content-type', 'application/vnd.android.package-archive');
    headers.set('content-disposition', `attachment; filename="mijharak-${v.versionName}.apk"`);
    if (v.size) headers.set('content-length', String(v.size));
    if (v.sha256) {
      headers.set('etag', `"${v.sha256}"`);
      headers.set('x-apk-sha256', v.sha256);
    }
    // A release replaces the file at this path, so it must revalidate rather than sit in a cache for a week.
    headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(request.method === 'HEAD' ? null : file.body, { status: 200, headers });
  }

  return json({ error: 'not_found' }, 404);
}
