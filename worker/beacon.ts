import type { D1Database } from './types';
import { sessionPlayer, PLAYER_RE } from './session';
import { ipHash } from './leaderboard';

// Page-level tracking, kept as small and as anonymous as it can be.
// One row per page a visitor leaves: the path, how long they stayed on it, which page they came from
// (host only, never a full URL), the device class, and the signed-in player when there is one. A visitor
// with no account is counted as a browser by the random id the app already keeps on the device, which
// carries no name, no address and nothing that identifies a person.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const KEEP_DAYS = 90;
const MAX_ROWS = 20;

// Specimen and diagram pages carry an id each, so their raw paths would split one page into 1364 rows.
// They are folded to their section for the "most opened" list, and the id is dropped: it says which
// slide was opened, which is not what the owner is asking.
export function normalizePath(raw: unknown): string | null {
  if (typeof raw !== 'string' || raw.length > 200 || !raw.startsWith('/')) return null;
  const clean = raw.split('?')[0].split('#')[0].toLowerCase().replace(/[^a-z0-9/_-]/g, '');
  if (!clean) return null;
  const folded = clean.replace(/^\/(specimen|schemas)\/[^/]+/, '/$1/*');
  return folded.slice(0, 120);
}
const DEVICES = new Set(['phone', 'tablet', 'desktop']);
const refHost = (raw: unknown): string | null => {
  if (typeof raw !== 'string' || !raw) return null;
  const host = raw.replace(/^https?:\/\//, '').split('/')[0].toLowerCase().replace(/[^a-z0-9.-]/g, '');
  return host ? host.slice(0, 60) : null;
};

let beaconReady: Promise<void> | null = null;
export async function ensureBeaconSchema(db: D1Database): Promise<void> {
  // One probe answers "already set up" instead of three DDL statements on every batch. It asks for the column
  // this setup adds, not for the table: a probe that only checks the table says "done" on a database built
  // before the column existed, and the column then never gets added. That is exactly what happened once.
  beaconReady ??= (async () => {
    const has = await db.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('page_views') WHERE name = 'visitor'").first<{ n: number }>().catch(() => null);
    if (has && has.n > 0) return;
    await db.prepare('CREATE TABLE IF NOT EXISTS page_views (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, path TEXT NOT NULL, ms INTEGER NOT NULL, ref TEXT, device TEXT, player TEXT, browser TEXT)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS page_views_at ON page_views (at)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS page_views_player ON page_views (player, at)').run();
    // A random id the browser keeps, so anonymous page views can be counted as people. Nothing about the person
    // is stored with it: no address, no name, no fingerprint, and it is not derived from any of them.
    await db.prepare('ALTER TABLE page_views ADD COLUMN visitor TEXT').run().then(() => undefined, (e) => console.error('beacon_schema_visitor', e instanceof Error ? e.message : 'unknown'));
    await db.prepare('CREATE INDEX IF NOT EXISTS page_views_visitor ON page_views (visitor, at)').run().then(() => undefined, (e) => console.error('beacon_schema_visitor_index', e instanceof Error ? e.message : 'unknown'));
  })().catch((e) => { beaconReady = null; throw e; });
  return beaconReady;
}

// POST /api/beacon {rows:[{p,ms,r,d}], b}: one batch per navigation or page hide, sent with sendBeacon.
export async function handleBeacon(request: Request, db: D1Database, now = Date.now()): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const body = await request.json().catch(() => null) as { rows?: unknown; b?: unknown; v?: unknown } | null;
  // The visitor id: 16-40 characters of a random id the browser generated for itself. Anything else is ignored
  // rather than stored, so a crafted value cannot become a column of junk.
  const visitor = typeof body?.v === 'string' && /^[A-Za-z0-9_-]{16,40}$/.test(body.v) ? body.v : null;
  const incoming = Array.isArray(body?.rows) ? body.rows.slice(0, MAX_ROWS) : [];
  if (incoming.length === 0) return json({ ok: true, saved: 0 });
  await ensureBeaconSchema(db);
  // A stranger can post here, so it is capped per address: a real browser sends one batch per page,
  // and this leaves room for a heavy session while stopping a loop from filling the table.
  const ip = await ipHash(request);
  await db.prepare('CREATE TABLE IF NOT EXISTS beacon_rl (ip TEXT NOT NULL, at INTEGER NOT NULL)').run().catch(() => undefined);
  const hits = await db.prepare('SELECT COUNT(*) AS n FROM beacon_rl WHERE ip = ? AND at > ?').bind(ip, now - 3600_000).first<{ n: number }>().catch(() => null);
  if ((hits?.n ?? 0) >= 600) return json({ error: 'rate_limited' }, 429);
  await db.prepare('INSERT INTO beacon_rl (ip, at) VALUES (?, ?)').bind(ip, now).run().catch(() => undefined);
  await db.prepare('DELETE FROM beacon_rl WHERE at < ?').bind(now - 86400_000).run().catch(() => undefined);
  const player = await sessionPlayer(request, db, now).catch(() => null);
  const browser = typeof body?.b === 'string' && PLAYER_RE.test(body.b) ? body.b : null;
  const statements = [];
  for (const row of incoming as { p?: unknown; ms?: unknown; r?: unknown; d?: unknown }[]) {
    const path = normalizePath(row?.p);
    if (!path) continue;
    const ms = Math.max(0, Math.min(3_600_000, Math.round(Number(row?.ms) || 0)));
    const device = typeof row?.d === 'string' && DEVICES.has(row.d) ? row.d : null;
    statements.push(db.prepare('INSERT INTO page_views (at, path, ms, ref, device, player, browser, visitor) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(now, path, ms, refHost(row?.r), device, player, player ? null : browser, player ? null : visitor));
  }
  if (statements.length === 0) return json({ ok: true, saved: 0 });
  // A save that failed is reported as a save that failed. Swallowing this is how a table can look healthy
  // while every row is being rejected - the endpoint said ok:true for hours while nothing was written.
  try {
    await db.batch(statements);
  } catch (e) {
    console.error('beacon_save', e instanceof Error ? e.message : 'unknown');
    return json({ ok: false, saved: 0, error: 'not_saved' }, 500);
  }
  if (Math.random() < 0.02) await db.prepare('DELETE FROM page_views WHERE at < ?').bind(now - KEEP_DAYS * 86400_000).run().catch(() => undefined);
  return json({ ok: true, saved: statements.length });
}
