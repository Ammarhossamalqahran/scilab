import type { D1Database } from './types';
import { requireSession, startSession } from './session';
import { staffRole } from './names';

// Where an account came from. Two doors exist: the site's own sign-in page ('web') and the app's one-time
// handshake ('android'). The source is written by the sign-in flow itself. The browser flow never reads a
// source from the request, and the only thing that can mark an account 'android' is a code this server
// issued on its own page and then redeemed once, so a browser cannot claim to be the app.
//
// Accounts that existed before any of this was recorded are marked 'web' with inferred = 1: the site's page
// was the only door then, but it was never recorded, and the dashboard says so rather than showing a clean
// number that is partly a guess.
export type Source = 'web' | 'android';

// Which door a request came through. The app marks every request with X-Client: android; nothing else can
// set that header in a way that survives a cross-site request, and the value is only ever used to label a
// sign-in, never to grant anything.
export const doorOf = (request: Request): Source =>
  ((request.headers.get('x-client') ?? '').trim().toLowerCase() === 'android' ? 'android' : 'web');

let ready: Promise<void> | null = null;
export function ensureSourceSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // The probe asks for every column this setup adds, not just for the tables: a probe that stops at the
    // tables reports "already done" on a database built earlier, and the newer columns never arrive.
    const probe = await db.prepare(
      "SELECT (SELECT COUNT(*) FROM pragma_table_info('players') WHERE name = 'source') AS col, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sign_ins') AS tbl, (SELECT COUNT(*) FROM pragma_table_info('sign_ins') WHERE name = 'provider') AS prov",
    ).first<{ col: number; tbl: number; prov: number }>().catch(() => null);
    if (probe && probe.col > 0 && probe.tbl > 0 && probe.prov > 0) return;
    await db.prepare('ALTER TABLE players ADD COLUMN source TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE players ADD COLUMN source_inferred INTEGER').run().then(() => undefined, () => undefined);
    await db.prepare('CREATE TABLE IF NOT EXISTS sign_ins (id INTEGER PRIMARY KEY AUTOINCREMENT, player TEXT NOT NULL, source TEXT NOT NULL, at INTEGER NOT NULL, inferred INTEGER NOT NULL DEFAULT 0)').run();
    // Which door the account used: google or microsoft, recorded on the sign-in itself so one row can say
    // "Google, from the app" instead of needing the player row's latest value.
    await db.prepare('ALTER TABLE sign_ins ADD COLUMN provider TEXT').run().then(() => undefined, (e) => console.error('source_schema_provider', e instanceof Error ? e.message : 'unknown'));
    await db.prepare('CREATE INDEX IF NOT EXISTS sign_ins_at ON sign_ins (at)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS app_codes (code TEXT PRIMARY KEY, player TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0)').run();
    await db.prepare("UPDATE players SET source = 'web', source_inferred = 1 WHERE source IS NULL").run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// A request that carries the app's marker is attributed to the app in the visit table, once per Cairo day per
// player: the column counts sign-ins by door, and without this an account that stays signed in inside the app
// never appears there at all.
export async function noteAppVisit(db: D1Database, player: string, now = Date.now()): Promise<void> {
  try {
    await ensureSourceSchema(db);
    const day = new Date(now + 2 * 3600_000).toISOString().slice(0, 10);
    const seen = await db.prepare("SELECT 1 AS x FROM sign_ins WHERE player = ? AND source = 'android' AND date(at / 1000, 'unixepoch', '+2 hours') = ? LIMIT 1").bind(player, day).first<{ x: number }>();
    if (seen) return;
    await db.prepare('UPDATE players SET source = ?, source_inferred = 0 WHERE id = ?').bind('android', player).run().catch(() => undefined);
    await db.prepare('INSERT INTO sign_ins (player, source, at, inferred) VALUES (?, ?, ?, 0)').bind(player, 'android', now).run().catch(() => undefined);
  } catch { /* counting must never break a request */ }
}

export async function recordSignIn(db: D1Database, player: string, source: Source, now: number, inferred = 0, provider: string | null = null): Promise<void> {
  await db.prepare('UPDATE players SET source = ?, source_inferred = ? WHERE id = ?').bind(source, inferred, player).run().catch(() => undefined);
  await db.prepare('INSERT INTO sign_ins (player, source, at, inferred, provider) VALUES (?, ?, ?, ?, ?)').bind(player, source, now, inferred, provider).run().catch(() => undefined);
}

const CODE_MS = 5 * 60_000;
const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes, so a code read off a screen is unambiguous
function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return [...bytes].map((b) => alphabet[b % alphabet.length]).join('');
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleAppLink(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  await ensureSourceSchema(db);

  // POST /api/app/code: a signed-in student on the site's own page asks for a code to hand to the app.
  if (url.pathname === '/api/app/code') {
    const auth = await requireSession(request, db, undefined, now);
    if ('response' in auth) return auth.response;
    await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
    const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'appcode' AND ip = ? AND at > ?").bind(auth.player, now - 3600_000).first<{ n: number }>();
    if ((n?.n ?? 0) >= 10) return json({ error: 'rate_limited' }, 429);
    await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('appcode', ?, ?)").bind(auth.player, now).run();
    await db.prepare('DELETE FROM app_codes WHERE expires < ?').bind(now - 86400_000).run().catch(() => undefined);
    const code = newCode();
    await db.prepare('INSERT INTO app_codes (code, player, created, expires, used) VALUES (?, ?, ?, ?, 0)').bind(code, auth.player, now, now + CODE_MS).run();
    return json({ code, expires: now + CODE_MS, expiresInSeconds: CODE_MS / 1000 });
  }

  // POST /api/app/redeem {code}: the app trades a code for a session. Single use, five minutes.
  if (url.pathname === '/api/app/redeem') {
    const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
    const code = typeof body?.code === 'string' ? body.code.trim().toLowerCase() : '';
    if (!/^[a-z2-9]{10}$/.test(code)) return json({ error: 'bad_code' }, 400);
    const row = await db.prepare('SELECT player, expires, used FROM app_codes WHERE code = ?').bind(code).first<{ player: string; expires: number; used: number }>();
    if (!row) return json({ error: 'bad_code' }, 404);
    if (row.used) return json({ error: 'code_used' }, 409);
    if (row.expires < now) return json({ error: 'code_expired' }, 410);
    // One winner: the UPDATE only changes a row that is still unused, so two racing redemptions cannot both pass.
    const burned = await db.prepare('UPDATE app_codes SET used = 1 WHERE code = ? AND used = 0').bind(code).run() as unknown as { meta?: { changes?: number } };
    if (burned.meta && burned.meta.changes === 0) return json({ error: 'code_used' }, 409);
    const session = await startSession(db, row.player, now);
    await recordSignIn(db, row.player, 'android', now, 0, 'handshake');
    const player = await db.prepare('SELECT nick, avatar, frame FROM players WHERE id = ?').bind(row.player).first<{ nick: string; avatar: string | null; frame: string | null }>();
    const role = await staffRole(db, row.player);
    const out = json({ player: row.player, nick: player?.nick ?? null, avatar: player?.avatar ?? null, frame: player?.frame ?? null, role, staff: role !== 'student', session: session.token, source: 'android' });
    // The same token the body carries, in the header every session-guarded route also accepts.
    out.headers.set('x-session-token', session.token);
    return out;
  }

  return json({ error: 'not_found' }, 404);
}

// Totals and a per-day split for the owner's dashboard. `inferred` is kept separate so a backfilled row is
// never counted as if it had been recorded.
export async function sourceCounts(db: D1Database, now: number): Promise<{
  totals: { source: string; players: number; inferred: number }[];
  days: { day: string; web: number; android: number; inferred: number }[];
  recorded: number; inferred: number;
}> {
  await ensureSourceSchema(db);
  const totals = await db.prepare("SELECT COALESCE(source, 'unknown') AS source, COUNT(*) AS players, SUM(CASE WHEN source_inferred = 1 THEN 1 ELSE 0 END) AS inferred FROM players GROUP BY COALESCE(source, 'unknown') ORDER BY players DESC").all<{ source: string; players: number; inferred: number }>().catch(() => ({ results: [] as { source: string; players: number; inferred: number }[] }));
  const since = now - 30 * 86400_000;
  const rows = await db.prepare("SELECT date(at / 1000, 'unixepoch', '+2 hours') AS day, SUM(CASE WHEN source = 'web' THEN 1 ELSE 0 END) AS web, SUM(CASE WHEN source = 'android' THEN 1 ELSE 0 END) AS android, SUM(inferred) AS inferred FROM sign_ins WHERE at >= ? GROUP BY day ORDER BY day DESC").bind(since).all<{ day: string; web: number; android: number; inferred: number }>().catch(() => ({ results: [] as { day: string; web: number; android: number; inferred: number }[] }));
  const sum = (k: 'players' | 'inferred') => (totals.results ?? []).reduce((n, r) => n + Number(r[k] ?? 0), 0);
  const inferred = sum('inferred');
  return { totals: totals.results ?? [], days: rows.results ?? [], recorded: sum('players') - inferred, inferred };
}
