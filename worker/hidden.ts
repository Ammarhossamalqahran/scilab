import type { D1Database, Env } from './types';
import { authorize } from './admin';

// Hidden specimens and plates. Hiding is a flag, never a delete: a row with hidden = 0 is an explicit
// un-hide, which is why the row stays. The built data is untouched; the reader decides what to show.
export type HideKind = 'specimen' | 'plate';
const SLUG = /^[a-z0-9-]{1,80}$/;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
export function ensureHiddenSchema(db: D1Database): Promise<void> {
  ready ??= db.prepare('CREATE TABLE IF NOT EXISTS hidden_items (kind TEXT NOT NULL, slug TEXT NOT NULL, hidden INTEGER NOT NULL, by TEXT, at INTEGER NOT NULL, PRIMARY KEY (kind, slug))').run()
    .then(() => undefined)
    .catch((e) => { ready = null; throw e; });
  return ready;
}

// A short in-isolate cache: a hide must show up quickly, but not cost a query on every content request.
const cache = new Map<HideKind, { at: number; set: Set<string> }>();
const TTL = 30_000;

export async function hiddenSlugs(db: D1Database, kind: HideKind, now = Date.now()): Promise<Set<string>> {
  const hit = cache.get(kind);
  if (hit && now - hit.at < TTL) return hit.set;
  await ensureHiddenSchema(db);
  const rows = await db.prepare('SELECT slug FROM hidden_items WHERE kind = ? AND hidden = 1').bind(kind).all<{ slug: string }>().catch(() => ({ results: [] as { slug: string }[] }));
  const set = new Set((rows.results ?? []).map((r) => r.slug));
  cache.set(kind, { at: now, set });
  return set;
}
export function forgetHidden(kind: HideKind): void { cache.delete(kind); }

async function exists(env: Env, kind: HideKind, slug: string, origin: string): Promise<boolean> {
  try {
    if (kind === 'specimen') {
      const res = await env.ASSETS.fetch(new Request(new URL('/api/specimens.json', origin).toString()));
      if (!res.ok) return false;
      const all = JSON.parse(await res.text()) as { slug?: string }[];
      return all.some((s) => s.slug === slug);
    }
    const res = await env.ASSETS.fetch(new Request(new URL('/api/schemas.json', origin).toString()));
    if (!res.ok) return false;
    const all = JSON.parse(await res.text()) as { plates?: { id: string }[] };
    return (all.plates ?? []).some((p) => p.id === slug);
  } catch { return false; }
}

export async function handleAdminHidden(request: Request, env: Env, url: URL, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const db = env.DB;
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureHiddenSchema(db);

  if (url.pathname === '/api/admin/hidden' && request.method === 'GET') {
    const rows = await db.prepare('SELECT kind, slug, hidden, by, at FROM hidden_items ORDER BY at DESC LIMIT 500').all<{ kind: string; slug: string; hidden: number; by: string | null; at: number }>();
    const pick = (kind: HideKind) => (rows.results ?? []).filter((r) => r.kind === kind).map((r) => ({ slug: r.slug, hidden: !!r.hidden, by: r.by, at: r.at }));
    return json({ specimens: pick('specimen'), plates: pick('plate') });
  }

  if (url.pathname === '/api/admin/hide' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as { kind?: unknown; slug?: unknown; hidden?: unknown } | null;
    const kind = body?.kind === 'specimen' || body?.kind === 'plate' ? body.kind as HideKind : null;
    const slug = typeof body?.slug === 'string' ? body.slug.trim() : '';
    if (!kind || !SLUG.test(slug) || typeof body?.hidden !== 'boolean') return json({ error: 'bad_request' }, 400);
    if (!(await exists(env, kind, slug, url.origin))) return json({ error: 'no_slug' }, 404);
    const by = request.headers.get('x-session-token') ? 'session' : 'key';
    await db.prepare('INSERT INTO hidden_items (kind, slug, hidden, by, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, slug) DO UPDATE SET hidden = excluded.hidden, by = excluded.by, at = excluded.at')
      .bind(kind, slug, body.hidden ? 1 : 0, by, now).run();
    forgetHidden(kind);
    return json({ ok: true, hidden: body.hidden, kind, slug });
  }
  return json({ error: 'not_found' }, 404);
}
