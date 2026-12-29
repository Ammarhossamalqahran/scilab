import { awardFrames, earnedList, recordVisit, shownFrames } from './frames';
import { ensurePhotoSchema } from './photo';
import type { D1Database } from './types';
import { notifyAdmin } from './adminPush';
import { requireSession } from './session';
import { isStaff, nickBlocked, screenNick } from './names';

// Rules the server enforces. The game itself runs in the browser, so these checks make cheating
// harder, not impossible: a server-issued game ticket, minimum/maximum play time, a cap on answers per
// second, a score that must match the answer count, one-time tickets and per-IP rate limits.
const BONUS_STEP = 2; const BONUS_MAX_STREAK_STEPS = 5; // mirrors the client: 10 + min(streak-1, 5) * 2 per answer
const STARTS_PER_10_MIN = 60; // mobile networks put many students behind one IP
const SUBMITS_PER_HOUR = 8;
// Game modes. The ticket (issued by the server) fixes the mode, so a client cannot post a score into another mode.
type Mode = 'sprint60' | 'tf' | 'dept' | 'survival';
const MODES: Record<Mode, { seconds: number; minElapsed: number; maxElapsed: number; minPerAnswer: number; maxCorrect: number }> = {
  sprint60: { seconds: 60, minElapsed: 48, maxElapsed: 180, minPerAnswer: 1.3, maxCorrect: 60 },
  dept: { seconds: 45, minElapsed: 38, maxElapsed: 150, minPerAnswer: 1.1, maxCorrect: 40 }, // which department: +8 +streak bonus (max +5) per right answer, wrong answers cost nothing
  survival: { seconds: 600, minElapsed: 5, maxElapsed: 900, minPerAnswer: 1.3, maxCorrect: 60 }, // 3 lives, 10 s per question, scoring like the 60-second game
  tf: { seconds: 45, minElapsed: 38, maxElapsed: 150, minPerAnswer: 0.9, maxCorrect: 50 }, // true/false: +5 +streak bonus (max +5) per right answer, -3 per wrong, never below 0
};
const asMode = (v: unknown): Mode => (v === 'tf' ? 'tf' : v === 'dept' ? 'dept' : v === 'survival' ? 'survival' : 'sprint60');
export function maxScoreDept(correct: number): number { let t = 0; for (let i = 0; i < correct; i++) t += 8 + Math.min(i, 5); return t; }
export function maxScoreTf(correct: number): number { let t = 0; for (let i = 0; i < correct; i++) t += 5 + Math.min(i, 5); return t; }
const NICK_RE = /^[\p{L}\p{N}][\p{L}\p{N} _\-.]{1,15}$/u;

const json = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra } });

let ready: Promise<void> | null = null;
export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // One cheap read first. The DDL below is only needed on a fresh database, and running it on every
    // cold isolate cost about a second per request: fifteen round trips instead of one. If the probe
    // cannot answer (or anything is missing), the full setup runs exactly as before.
    const probe = await db.prepare(
      "SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = 'scores_mode_at') AS idx, (SELECT COUNT(*) FROM pragma_table_info('players') WHERE name = 'frame') AS frame_col, (SELECT COUNT(*) FROM pragma_table_info('scores') WHERE name = 'mode') AS mode_col",
    ).first<{ idx: number; frame_col: number; mode_col: number }>().catch(() => null);
    if (probe && probe.idx > 0 && probe.frame_col > 0 && probe.mode_col > 0) return;
    await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, nick TEXT NOT NULL, nick_lc TEXT NOT NULL UNIQUE, created INTEGER NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS scores (id INTEGER PRIMARY KEY AUTOINCREMENT, player_id TEXT NOT NULL, score INTEGER NOT NULL, correct INTEGER NOT NULL, streak INTEGER NOT NULL, at INTEGER NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS scores_at ON scores (at)'),
    db.prepare('CREATE INDEX IF NOT EXISTS scores_player ON scores (player_id)'),
    // The leaderboard reads one mode over one period, then groups by player: without this index D1 scans
    // every score ever recorded and the request takes a second or two.
    db.prepare('CREATE INDEX IF NOT EXISTS scores_mode_at ON scores (mode, at, player_id, score)'),
    db.prepare('CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, started INTEGER NOT NULL, used INTEGER NOT NULL DEFAULT 0, ip TEXT NOT NULL)'),
    ]);
    for (const t of ['scores', 'games']) await db.prepare(`ALTER TABLE ${t} ADD COLUMN mode TEXT NOT NULL DEFAULT 'sprint60'`).run().then(() => undefined, () => undefined);
    for (const col of ['code_hash TEXT', 'avatar TEXT', 'owner INTEGER', 'frame TEXT']) await db.prepare(`ALTER TABLE players ADD COLUMN ${col}`).run().then(() => undefined, () => undefined); // already there
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export async function ipHash(request: Request): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const data = new TextEncoder().encode(`scilab-rate:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function maxScoreFor(correct: number): number {
  // Best case for `correct` answers in a row: 10, 12, 14, 16, 18, 20, 20, ...
  let total = 0;
  for (let i = 0; i < correct; i++) total += 10 + Math.min(i, BONUS_MAX_STREAK_STEPS) * BONUS_STEP;
  return total;
}

export async function handleLeaderboard(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureSchema(db);
  await ensurePhotoSchema(db);

  if (url.pathname === '/api/leaderboard' && request.method === 'GET') {
    const period = url.searchParams.get('period') === 'all' ? 'all' : 'week';
    const mode = asMode(url.searchParams.get('mode'));
    const since = period === 'week' ? now - 7 * 86400_000 : 0;
    const rows = await db.prepare(
      "SELECT p.nick AS nick, p.avatar AS avatar, p.id AS id, p.owner AS owner, p.frame AS frame, MAX(s.score) AS score, MAX(CASE WHEN ph.status = 'approved' THEN ph.pub END) AS photo FROM scores s JOIN players p ON p.id = s.player_id LEFT JOIN photos ph ON ph.player_id = p.id WHERE s.at >= ? AND s.mode = ? GROUP BY s.player_id ORDER BY score DESC, MIN(s.at) ASC LIMIT 20",
    ).bind(since, mode).all<{ id: string; nick: string; avatar: string | null; owner: number | null; frame: string | null; score: number; photo: string | null }>();
    await shownFrames(db, rows.results);
    return json({ period, mode, entries: rows.results.map(({ id: _id, ...e }) => e) }, 200, { 'cache-control': 'public, max-age=30' });
  }

  // POST /api/visit {player}: records today (Cairo day) for this player; the server's clock is the only source of the day.
  if (url.pathname === '/api/visit' && request.method === 'POST') {
    const b = (await request.json().catch(() => null)) as { player?: unknown } | null;
    const claimed = typeof b?.player === 'string' ? b.player : '';
    const auth = await requireSession(request, db, claimed, now);
    if ('response' in auth) return auth.response;
    const pl = auth.player;
    await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
    const ip = await ipHash(request);
    const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'visit' AND ip = ? AND at > ?").bind(ip, now - 3600_000).first<{ n: number }>();
    if ((n?.n ?? 0) >= 300) return json({ error: 'rate_limited' }, 429);
    await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('visit', ?, ?)").bind(ip, now).run();
    return json(await recordVisit(db, pl, now));
  }

  // GET /api/me/frames?player=<id>: frames this player earned on the server.
  if (url.pathname === '/api/me/frames' && request.method === 'GET') {
    const claimed = url.searchParams.get('player') ?? '';
    const auth = await requireSession(request, db, claimed, now);
    if ('response' in auth) return auth.response;
    return json({ earned: await earnedList(db, auth.player) });
  }

  // GET /api/me/best?player=<id>: this player's own best and number of submitted games per mode (current scoreboard period).
  // Read only. Scores still come only from server-issued tickets, so a client cannot set these.
  if (url.pathname === '/api/me/best' && request.method === 'GET') {
    const claimed = url.searchParams.get('player') ?? '';
    const auth = await requireSession(request, db, claimed, now);
    if ('response' in auth) return auth.response;
    const player = auth.player;
    const rows = await db.prepare('SELECT mode, MAX(score) AS best, MAX(streak) AS streak, COUNT(*) AS games FROM scores WHERE player_id = ? GROUP BY mode').bind(player).all<{ mode: string; best: number; streak: number; games: number }>();
    const out: Record<string, { best: number; bestStreak: number; games: number }> = {};
    for (const r of rows.results ?? []) out[asMode(r.mode)] = { best: r.best, bestStreak: r.streak, games: r.games };
    return json({ modes: out });
  }

  if (url.pathname === '/api/nick' && request.method === 'GET') {
    // Is this name free for this player? Final check still happens when a score is posted.
    const n = (url.searchParams.get('n') ?? '').trim().replace(/\s+/g, ' ');
    const player = url.searchParams.get('player') ?? '';
    if (!NICK_RE.test(n)) return json({ available: false, reason: 'bad_nick' });
    const owner = await db.prepare('SELECT id FROM players WHERE nick_lc = ?').bind(n.toLowerCase()).first<{ id: string }>();
    return json({ available: !owner || owner.id === player });
  }

  if (url.pathname === '/api/game/start' && request.method === 'POST') {
    // Browsing is open to everyone, but a scored game is an action: no ticket without a Google session.
    const gate = await requireSession(request, db, undefined, now);
    if ('response' in gate) return gate.response;
    const ip = await ipHash(request);
    const recent = await db.prepare('SELECT COUNT(*) AS n FROM games WHERE ip = ? AND started > ?').bind(ip, now - 600_000).first<{ n: number }>();
    if ((recent?.n ?? 0) >= STARTS_PER_10_MIN) return json({ error: 'rate_limited' }, 429);
    const mode = asMode(((await request.json().catch(() => null)) as { mode?: unknown } | null)?.mode);
    const id = crypto.randomUUID();
    await db.batch([
      db.prepare('INSERT INTO games (id, started, ip, mode) VALUES (?, ?, ?, ?)').bind(id, now, ip, mode),
      db.prepare('DELETE FROM games WHERE started < ?').bind(now - 86400_000),
    ]);
    return json({ ticket: id, seconds: MODES[mode].seconds, mode });
  }

  if (url.pathname === '/api/score' && request.method === 'POST') {
    let body: Record<string, unknown>;
    try { body = (await request.json()) as Record<string, unknown>; } catch { return json({ error: 'bad_json' }, 400); }
    const ticket = typeof body.ticket === 'string' ? body.ticket : '';
    const claimed = typeof body.player === 'string' ? body.player : '';
    const nick = typeof body.nick === 'string' ? body.nick.trim().replace(/\s+/g, ' ') : '';
    const score = Number(body.score); const correct = Number(body.correct); const streak = Number(body.streak);
    if (!/^[0-9a-f-]{36}$/.test(ticket)) return json({ error: 'bad_request' }, 400);
    // A score is only ever recorded for the signed-in player: the id in the body can only agree with it.
    const auth = await requireSession(request, db, claimed, now);
    if ('response' in auth) return auth.response;
    const player = auth.player;
    if (!NICK_RE.test(nick)) return json({ error: 'bad_nick' }, 400);
    // The same screen the rename endpoint applies: a score post also writes players.nick, so a reserved or
    // obscene name must not get in through this door either. The owner keeps his own name.
    const nickVerdict = screenNick(nick);
    if (nickVerdict && !(nickVerdict.code === 'nick_impersonation' && (await isStaff(db, player)))) {
      return json({ error: nickVerdict.code, messageAr: nickVerdict.messageAr }, 400);
    }
    if (![score, correct, streak].every((n) => Number.isInteger(n) && n >= 0)) return json({ error: 'bad_numbers' }, 400);
    const game = await db.prepare('SELECT started, used, mode FROM games WHERE id = ?').bind(ticket).first<{ started: number; used: number; mode: string }>();
    if (!game || game.used) return json({ error: 'bad_ticket' }, 403);
    const mode = asMode(game.mode); const rules = MODES[mode];
    const plausible = mode === 'tf'
      ? streak <= correct && correct <= rules.maxCorrect && score <= maxScoreTf(correct)
      : mode === 'dept'
      ? streak <= correct && correct <= rules.maxCorrect && score <= maxScoreDept(correct) && score >= correct * 8
      : streak <= correct && correct <= rules.maxCorrect && score <= maxScoreFor(correct) && score >= correct * 10;
    if (!plausible) return json({ error: 'implausible' }, 422);
    const elapsed = (now - game.started) / 1000;
    if (elapsed < rules.minElapsed || elapsed > rules.maxElapsed) return json({ error: 'bad_timing' }, 422);
    if (correct * rules.minPerAnswer > elapsed) return json({ error: 'implausible' }, 422);

    const hourly = await db.prepare('SELECT COUNT(*) AS n FROM scores WHERE player_id = ? AND at > ?').bind(player, now - 3600_000).first<{ n: number }>();
    if ((hourly?.n ?? 0) >= SUBMITS_PER_HOUR) return json({ error: 'rate_limited' }, 429);

    const used = await db.prepare('UPDATE games SET used = 1 WHERE id = ? AND used = 0').bind(ticket).run() as unknown as { meta?: { changes?: number } };
    if (used.meta && used.meta.changes === 0) return json({ error: 'bad_ticket' }, 403);

    const lc = nick.toLowerCase();
    if (await nickBlocked(db, player, lc)) return json({ error: 'nick_reserved' }, 409);
    const owner = await db.prepare('SELECT id FROM players WHERE nick_lc = ?').bind(lc).first<{ id: string }>();
    if (owner && owner.id !== player) return json({ error: 'nick_taken' }, 409);
    // There is no anonymous player any more: the row must already exist, created by a Google sign-in.
    const mine = await db.prepare('SELECT id FROM players WHERE id = ?').bind(player).first<{ id: string }>();
    if (!mine) return json({ error: 'no_profile' }, 403);
    const statements = [
      db.prepare('UPDATE players SET nick = ?, nick_lc = ? WHERE id = ?').bind(nick, lc, player),
      db.prepare('INSERT INTO scores (player_id, score, correct, streak, at, mode) VALUES (?, ?, ?, ?, ?, ?)').bind(player, score, correct, streak, now, mode),
    ];
    const prevTop = await db.prepare('SELECT MAX(score) AS m FROM scores WHERE mode = ?').bind(mode).first<{ m: number | null }>().catch(() => null);
    try { await db.batch(statements); } catch { return json({ error: 'nick_taken' }, 409); }
    await awardFrames(db, player, mode, score, now).catch(() => []);
    if (!mine) await notifyAdmin(db, 'user', now);
    if (mode === 'sprint60' && prevTop?.m != null && score > prevTop.m) await notifyAdmin(db, 'record', now);
    const rank = await db.prepare('SELECT COUNT(*) + 1 AS rank FROM (SELECT MAX(score) AS m FROM scores WHERE at >= ? AND mode = ? GROUP BY player_id) WHERE m > ?').bind(now - 7 * 86400_000, mode, score).first<{ rank: number }>();
    return json({ ok: true, weekRank: rank?.rank ?? null });
  }

  return json({ error: 'not_found' }, 404);
}

// Monthly cleanup (cron on the 1st). Before wiping, the previous month's top 50 players (name, best
// score, date) are copied to leaderboard_archive so giveaway winners can still be looked up. Then all
// scores and game tickets are deleted. Nicknames (players) and push subscriptions are kept.
export async function purgeLeaderboard(db: D1Database, now = Date.now()): Promise<void> {
  await ensureSchema(db);
  const label = new Date(now - 86400_000).toISOString().slice(0, 7); // the month that just ended
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS leaderboard_archive (month TEXT NOT NULL, nick TEXT NOT NULL, score INTEGER NOT NULL, at INTEGER NOT NULL)'),
  ]);
  await db.batch([
    db.prepare('DELETE FROM leaderboard_archive WHERE month = ?').bind(label),
    db.prepare('INSERT INTO leaderboard_archive (month, nick, score, at) SELECT ?, p.nick, MAX(s.score), MIN(s.at) FROM scores s JOIN players p ON p.id = s.player_id WHERE s.mode = \'sprint60\' GROUP BY s.player_id ORDER BY MAX(s.score) DESC, MIN(s.at) ASC LIMIT 50').bind(label),
    db.prepare('DELETE FROM scores'),
    db.prepare('DELETE FROM games'),
  ]);
}
