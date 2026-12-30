import type { D1Database } from './types';
import { ensureSchema, ipHash } from './leaderboard';
import { requireSession } from './session';
import { awardFromProgress } from './achievements';

// Exam progress (right/wrong per specimen) kept per player so wrong-answer review survives a new device.
// Same trust level as /api/profile: whoever holds the player id (kept in the browser, restored with the personal code) can read and write it.
// Only players who made a profile (name + code) can sync; everyone else keeps progress in the browser only.
const MAX_ENTRIES = 3000;
const MAX_COUNT = 100000;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,80}$/;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type Entry = { right: number; wrong: number };
type Progress = Record<string, Entry>;

export function cleanProgress(value: unknown): Progress | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const out: Progress = {};
  for (const [id, raw] of Object.entries(value as Record<string, unknown>)) {
    if (Object.keys(out).length >= MAX_ENTRIES) break;
    const e = raw as Partial<Entry> | null;
    if (!ID_RE.test(id) || !e || !Number.isInteger(e.right) || !Number.isInteger(e.wrong)) continue;
    const right = e.right as number; const wrong = e.wrong as number;
    if (right < 0 || wrong < 0 || right > MAX_COUNT || wrong > MAX_COUNT) continue;
    out[id] = { right, wrong };
  }
  return out;
}
// Counters only grow, so the larger value per specimen is the safe merge when two devices were used.
export function mergeProgress(a: Progress, b: Progress): Progress {
  const out: Progress = { ...a };
  for (const [id, e] of Object.entries(b)) {
    const cur = out[id];
    out[id] = cur ? { right: Math.max(cur.right, e.right), wrong: Math.max(cur.wrong, e.wrong) } : e;
  }
  return out;
}

let ready: Promise<void> | null = null;
function ensureProgressSchema(db: D1Database): Promise<void> {
  ready ??= ensureSchema(db).then(async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS player_progress (player TEXT PRIMARY KEY, data TEXT NOT NULL, updated INTEGER NOT NULL)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  }).catch((e) => { ready = null; throw e; });
  return ready;
}

// GET /api/progress?player=ID -> {progress}
// POST /api/progress {player, progress, replace?} -> {progress} (merged). replace:true overwrites (used by "reset progress").
export async function handleProgress(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureProgressSchema(db);
  const ip = await ipHash(request);
  const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'progress' AND ip = ? AND at > ?").bind(ip, now - 3600_000).first<{ n: number }>();
  if ((n?.n ?? 0) >= 240) return json({ error: 'rate_limited' }, 429);
  await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('progress', ?, ?)").bind(ip, now).run();

  let player = ''; let incoming: Progress | null = null; let replace = false;
  if (request.method === 'GET') {
    player = url.searchParams.get('player') ?? '';
  } else if (request.method === 'POST') {
    const text = await request.text();
    if (text.length > 200_000) return json({ error: 'too_large' }, 413);
    let body: { player?: unknown; progress?: unknown; replace?: unknown } | null = null;
    try { body = JSON.parse(text); } catch { body = null; }
    player = typeof body?.player === 'string' ? body.player : '';
    incoming = cleanProgress(body?.progress);
    replace = body?.replace === true;
    if (!incoming) return json({ error: 'bad_request' }, 400);
  } else return json({ error: 'not_found' }, 404);
  if (!/^[0-9a-f-]{36}$/.test(player)) return json({ error: 'bad_request' }, 400);
  const auth = await requireSession(request, db, player, now);
  if ('response' in auth) return auth.response;
  player = auth.player;
  const has = await db.prepare('SELECT id FROM players WHERE id = ?').bind(player).first();
  if (!has) return json({ error: 'no_profile' }, 404);

  const row = await db.prepare('SELECT data FROM player_progress WHERE player = ?').bind(player).first<{ data: string }>();
  let stored: Progress = {};
  try { stored = cleanProgress(JSON.parse(row?.data ?? '{}')) ?? {}; } catch { stored = {}; }
  if (request.method === 'GET') return json({ progress: stored });
  const next = replace ? incoming! : mergeProgress(stored, incoming!);
  await db.prepare('INSERT INTO player_progress (player, data, updated) VALUES (?, ?, ?) ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated').bind(player, JSON.stringify(next), now).run();
  // The save is also the moment a badge can be earned: it is the only place the server learns what was studied.
  await awardFromProgress(db, player, next, now).catch(() => undefined);
  return json({ progress: next });
}
