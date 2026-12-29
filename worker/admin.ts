import type { D1Database } from './types';
import { cairoDay } from './frames';
import { ensureSchema, ipHash } from './leaderboard';
import { ensureSourceSchema, sourceCounts } from './sources';
import { pushOne } from './push';
import { listPhotos, decidePhoto } from './photo';
import { listOpinions, decideOpinion } from './opinions';
import { validSession, SESSION_PREFIX } from './adminAuth';
import { sessionPlayer } from './session';
import { staffRole } from './names';
import { addAdminDevice, removeAdminDevice } from './adminPush';
import { ensureExamSchema, listExamAccounts, setExamRole } from './exam';
import { appendThread, cleanBody, ensureThreadSchema } from './threads';

// Owner-only view of the leaderboard, for picking giveaway winners. Protected by ADMIN_KEY, a secret
// set in the Cloudflare dashboard (never in the repo). Without it the endpoint stays closed.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

async function same(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const xa = new Uint8Array(x), ya = new Uint8Array(y);
  let d = 0; for (let i = 0; i < xa.length; i++) d |= xa[i] ^ ya[i];
  return d === 0;
}

export async function authorize(request: Request, db: D1Database, adminKey: string | undefined, now: number): Promise<Response | null> {
  // The app holds a session token rather than the admin key: a staff account (owner or doctor) is enough
  // here, so a lost phone is cut off by demoting the rank instead of rotating the one key everything uses.
  // A student session, or a token that resolves to nobody, is refused without counting as a failed key try.
  const token = (request.headers.get('x-session-token') ?? '').trim();
  if (/^[0-9a-f]{64}$/.test(token)) {
    await ensureSchema(db);
    const player = await sessionPlayer(request, db, now);
    if (player && (await staffRole(db, player)) !== 'student') return null;
    return json({ error: 'forbidden' }, 403);
  }
  const given = request.headers.get('x-admin-key') ?? '';
  const isSession = given.startsWith(SESSION_PREFIX);
  if (!isSession && (!adminKey || adminKey.length < 8)) return json({ error: 'admin_not_configured' }, 503);
  await ensureSchema(db);
  // A live owner session (256 random bits) is never locked out, so nobody can shut the owner out by sending bad keys.
  if (isSession && await validSession(db, given, now)) return null;
  // Failed tries are counted per caller (IP hash), not globally, and old rows are purged.
  await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  const ip = await ipHash(request);
  const fails = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'admin_fail' AND ip = ? AND at > ?").bind(ip, now - 600_000).first<{ n: number }>();
  if ((fails?.n ?? 0) >= 10) return json({ error: 'locked' }, 429);
  if (!isSession && await same(given, adminKey as string)) return null;
  await db.batch([
    db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('admin_fail', ?, ?)").bind(ip, now),
    db.prepare("DELETE FROM code_rl WHERE kind = 'admin_fail' AND at < ?").bind(now - 86400_000),
  ]);
  return json({ error: 'forbidden' }, 403);
}

// Who is acting: the staff player id when the call came with a session token, or 'key' when it came with
// the admin key. Only used to record who did something, never to decide whether they may.
export async function staffIdentity(request: Request, db: D1Database, now: number): Promise<string> {
  if (!request.headers.get('x-session-token')) return 'key';
  const player = await sessionPlayer(request, db, now).catch(() => null);
  return player ?? 'key';
}

// True when this call came in with a staff session rather than the admin key. The panel's destructive
// actions stay key-only: a phone that can approve and reject must not also be able to delete, even if the
// app is ever changed to call them.
export function sessionCaller(request: Request): boolean {
  return !!request.headers.get('x-session-token');
}

export async function ensureAuditSchema(db: D1Database): Promise<void> {
  await db.prepare('CREATE TABLE IF NOT EXISTS role_log (id TEXT PRIMARY KEY, at INTEGER NOT NULL, by TEXT NOT NULL, target TEXT NOT NULL, from_role TEXT, to_role TEXT)').run();
}

// GET /api/admin/audit?limit=50: who changed whose rank, newest first. A record only; nothing reads it
// to make a decision.
export async function handleAdminAudit(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureAuditSchema(db);
  const rows = await db.prepare('SELECT id, at, by, target, from_role, to_role FROM role_log ORDER BY at DESC LIMIT 50').all<{ id: string; at: number; by: string; target: string; from_role: string | null; to_role: string | null }>();
  const ids = [...new Set((rows.results ?? []).map((r) => r.by).filter((b) => /^[0-9a-f-]{36}$/.test(b)))];
  const nicks = new Map<string, string>();
  for (const id of ids) {
    const p = await db.prepare('SELECT nick FROM players WHERE id = ?').bind(id).first<{ nick: string }>().catch(() => null);
    if (p) nicks.set(id, p.nick);
  }
  return json({ entries: (rows.results ?? []).map((r) => ({ id: r.id, at: r.at, by: r.by, byNick: nicks.get(r.by) ?? null, target: r.target, fromRole: r.from_role, toRole: r.to_role })) });
}

// Threads, staff side. Same gate as the rest of the panel; nothing here deletes anything.
export async function handleAdminThreads(request: Request, db: D1Database, url: URL, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureThreadSchema(db);

  if (url.pathname === '/api/admin/threads' && request.method === 'GET') {
    const raw = Number(url.searchParams.get('limit'));
    const limit = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 100) : 50;
    const rows = await db.prepare(`SELECT m.player_id AS player, p.nick AS nick, m.body AS lastBody, m.created AS lastAt,
        (SELECT COUNT(*) FROM thread_msgs s WHERE s.player_id = m.player_id AND s.from_role = 'student' AND s.read_at IS NULL) AS unread
      FROM thread_msgs m JOIN players p ON p.id = m.player_id
      WHERE m.created = (SELECT MAX(x.created) FROM thread_msgs x WHERE x.player_id = m.player_id)
      ORDER BY m.created DESC LIMIT ?`).bind(limit).all<{ player: string; nick: string; lastBody: string; lastAt: number; unread: number }>();
    return json({ threads: (rows.results ?? []).map((r) => ({ player: r.player, nick: r.nick, lastBody: r.lastBody, lastAt: r.lastAt, unread: r.unread })) });
  }

  const m = url.pathname.match(/^\/api\/admin\/thread\/([0-9a-f-]{36})(\/[a-z]+)?$/);
  if (m) {
    const player = m[1];
    const action = m[2] ?? '';
    const who = await db.prepare('SELECT nick FROM players WHERE id = ?').bind(player).first<{ nick: string }>().catch(() => null);

    if (action === '' && request.method === 'GET') {
      const raw = Number(url.searchParams.get('limit'));
      const limit = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), 100) : 50;
      const before = Number(url.searchParams.get('before'));
      const rows = Number.isFinite(before) && before > 0
        ? await db.prepare('SELECT id, from_role, body, created, read_at FROM thread_msgs WHERE player_id = ? AND created < ? ORDER BY created DESC LIMIT ?').bind(player, before, limit).all<{ id: string; from_role: string; body: string; created: number; read_at: number | null }>()
        : await db.prepare('SELECT id, from_role, body, created, read_at FROM thread_msgs WHERE player_id = ? ORDER BY created DESC LIMIT ?').bind(player, limit).all<{ id: string; from_role: string; body: string; created: number; read_at: number | null }>();
      const messages = (rows.results ?? []).reverse().map((r) => ({ id: r.id, from: r.from_role === 'staff' ? 'staff' : 'student', body: r.body, at: r.created, readAt: r.read_at }));
      return json({ player, nick: who?.nick ?? null, messages });
    }

    if (action === '/reply' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { body?: unknown } | null;
      const text = cleanBody(body?.body);
      if (!text) return json({ error: 'bad_body' }, 400);
      const by = await staffIdentity(request, db, now);
      await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
      const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'thread_staff' AND ip = ? AND at > ?").bind(by, now - 3600_000).first<{ n: number }>();
      if ((n?.n ?? 0) >= 60) return json({ error: 'rate_limited' }, 429);
      await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('thread_staff', ?, ?)").bind(by, now).run();
      const message = await appendThread(db, player, 'staff', text, now, by);
      const subs = await db.prepare('SELECT endpoint FROM push_subs WHERE player_id = ?').bind(player).all<{ endpoint: string }>().catch(() => ({ results: [] as { endpoint: string }[] }));
      for (const { endpoint } of subs.results ?? []) await pushOne(db, endpoint).catch(() => false);
      return json({ ok: true, message });
    }

    if (action === '/read' && request.method === 'POST') {
      const body = await request.json().catch(() => null) as { ids?: unknown } | null;
      const ids = Array.isArray(body?.ids) ? (body!.ids as unknown[]).filter((x): x is string => typeof x === 'string').slice(0, 200) : null;
      const res = ids && ids.length
        ? await db.prepare(`UPDATE thread_msgs SET read_at = ? WHERE player_id = ? AND from_role = 'student' AND read_at IS NULL AND id IN (${ids.map(() => '?').join(',')})`).bind(now, player, ...ids).run()
        : await db.prepare("UPDATE thread_msgs SET read_at = ? WHERE player_id = ? AND from_role = 'student' AND read_at IS NULL").bind(now, player).run();
      return json({ ok: true, marked: res.meta?.changes ?? 0 });
    }
  }
  return json({ error: 'not_found' }, 404);
}

// POST /api/admin/push {action: 'subscribe'|'unsubscribe', endpoint}: registers this device for owner alerts.
export async function handleAdminPush(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { action?: unknown; endpoint?: unknown } | null;
  const ep = body?.endpoint;
  let ok = false;
  try { ok = typeof ep === 'string' && ep.length <= 600 && new URL(ep).protocol === 'https:'; } catch { ok = false; }
  if (!ok || (body?.action !== 'subscribe' && body?.action !== 'unsubscribe')) return json({ error: 'bad_request' }, 400);
  if (body.action === 'unsubscribe') { await removeAdminDevice(db, ep as string); return json({ ok: true }); }
  return (await addAdminDevice(db, ep as string, now)) ? json({ ok: true }) : json({ error: 'too_many_devices' }, 409);
}

export async function ensureWinnerSchema(db: D1Database): Promise<void> {
  await db.prepare('CREATE TABLE IF NOT EXISTS winner_msgs (player_id TEXT PRIMARY KEY, msg TEXT NOT NULL, created INTEGER NOT NULL, seen_at INTEGER)').run();
}

// POST /api/admin/winner {nick, message}: stores one private message for that player (replaces an older one).
export async function handleAdminWinner(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { nick?: unknown; message?: unknown } | null;
  const nick = typeof body?.nick === 'string' ? body.nick.trim() : '';
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!nick || message.length < 1 || message.length > 400) return json({ error: 'bad_request' }, 400);
  await ensureWinnerSchema(db);
  const player = await db.prepare('SELECT id FROM players WHERE nick_lc = ?').bind(nick.toLowerCase()).first<{ id: string }>();
  if (!player) return json({ error: 'no_such_player' }, 404);
  await db.prepare('INSERT INTO winner_msgs (player_id, msg, created, seen_at) VALUES (?, ?, ?, NULL) ON CONFLICT(player_id) DO UPDATE SET msg = excluded.msg, created = excluded.created, seen_at = NULL').bind(player.id, message, now).run();
  // The same text also lands in the player's thread, so a message sent from the old panel shows up where
  // the app reads messages, and the push below keeps working exactly as it did.
  await appendThread(db, player.id, 'staff', message, now, 'key').catch(() => undefined);
  const subs = await db.prepare('SELECT endpoint FROM push_subs WHERE player_id = ?').bind(player.id).all<{ endpoint: string }>().catch(() => ({ results: [] as { endpoint: string }[] }));
  let pushed = 0;
  for (const { endpoint } of subs.results) if (await pushOne(db, endpoint)) pushed++;
  return json({ ok: true, push: pushed > 0 ? 'sent' : 'no_push' });
}

export async function handleAdmin(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureWinnerSchema(db);
  const msgs = await db.prepare('SELECT p.nick AS nick, w.created AS created, w.seen_at AS seen_at FROM winner_msgs w JOIN players p ON p.id = w.player_id ORDER BY w.created DESC LIMIT 100').all();
  const month = new Date(now); month.setUTCDate(1); month.setUTCHours(0, 0, 0, 0);
  const best = (since: number) => db.prepare(
    'SELECT p.nick AS nick, MAX(s.score) AS score, MAX(s.correct) AS correct, COUNT(*) AS games, MAX(s.at) AS last_at FROM scores s JOIN players p ON p.id = s.player_id WHERE s.at >= ? AND s.mode = \'sprint60\' GROUP BY s.player_id ORDER BY score DESC, MIN(s.at) ASC LIMIT 200',
  ).bind(since).all();
  const [thisMonth, archive] = await Promise.all([
    best(month.getTime()),
    db.prepare('SELECT month, nick, score, at FROM leaderboard_archive ORDER BY month DESC, score DESC LIMIT 600').all().catch(() => ({ results: [] })),
  ]);
  return json({ month: month.toISOString().slice(0, 7), thisMonth: thisMonth.results, archive: archive.results, messages: msgs.results });
}

// POST /api/admin/code {code}: which name does this recovery code belong to? Lets the owner confirm a winner.
export async function handleAdminCode(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { code?: unknown } | null;
  const nick = null; // recovery codes are gone: there is nothing to look up
  return nick ? json({ nick }) : json({ error: 'no_match' }, 404);
}

// GET /api/admin/photos: pending and approved photos for review.
export async function handleAdminPhotos(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  return json({ photos: await listPhotos(db) });
}

// POST /api/admin/photo {pub, action: approve | reject | remove}
export async function handleAdminPhotoDecision(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { pub?: unknown; action?: unknown } | null;
  if (body?.action === 'remove' && sessionCaller(request)) return json({ error: 'destructive_not_allowed' }, 403);
  const ok = typeof body?.pub === 'string' && typeof body?.action === 'string' && await decidePhoto(db, body.pub, body.action);
  return ok ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}

// GET /api/admin/opinions: pending and approved student opinions.
export async function handleAdminOpinions(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  return json({ opinions: await listOpinions(db) });
}

// POST /api/admin/opinion {id, action: approve | reject | remove}
export async function handleAdminOpinionDecision(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { id?: unknown; action?: unknown } | null;
  if (body?.action === 'remove' && sessionCaller(request)) return json({ error: 'destructive_not_allowed' }, 403);
  return await decideOpinion(db, body?.id, body?.action) ? json({ ok: true }) : json({ error: 'not_found' }, 404);
}

// GET /api/admin/accounts: every registered exam email with its role, so the owner can promote a doctor.
export async function handleAdminAccounts(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  return json({ accounts: await listExamAccounts(db) });
}

// POST /api/admin/role {email, role: 'doctor' | 'student'}: the only way a doctor account exists.
export async function handleAdminRole(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { email?: unknown; role?: unknown } | null;
  const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const role = body?.role === 'doctor' ? 'doctor' : body?.role === 'student' ? 'student' : null;
  if (!email || !role) return json({ error: 'bad_request' }, 400);
  const before = await db.prepare('SELECT role FROM exam_roles WHERE email_lc = ?').bind(email).first<{ role: string }>().catch(() => null);
  const changed = await setExamRole(db, email, role);
  if (!changed) return json({ error: 'no_account' }, 404);
  // Who changed whose rank, kept as a record only.
  await ensureAuditSchema(db);
  await db.prepare('INSERT INTO role_log (id, at, by, target, from_role, to_role) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), now, await staffIdentity(request, db, now), email, before?.role ?? null, role).run().catch(() => undefined);
  return json({ ok: true });
}

// GET /api/admin/exam-state: every quiz with its switch positions and the three numbers that matter on
// exam night — started, submitted, and how many started without the guard.
export async function handleAdminExamState(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureExamSchema(db);
  const rows = await db.prepare('SELECT id, title, status, open, rounds, created FROM quizzes ORDER BY created DESC LIMIT 100').all<{ id: string; title: string; status: string; open: number; rounds: number; created: number }>().catch(() => ({ results: [] as { id: string; title: string; status: string; open: number; rounds: number; created: number }[] }));
  const out = [];
  for (const q of rows.results ?? []) {
    const control = await db.prepare('SELECT gate_mode, open FROM exam_control WHERE quiz_id = ?').bind(q.id).first<{ gate_mode: string | null; open: number | null }>().catch(() => null);
    const counts = await db.prepare("SELECT COUNT(*) AS started, SUM(CASE WHEN submitted IS NOT NULL THEN 1 ELSE 0 END) AS submitted, SUM(CASE WHEN unguarded = 1 THEN 1 ELSE 0 END) AS unguarded FROM quiz_attempts WHERE quiz_id = ? AND round = ?").bind(q.id, q.rounds).first<{ started: number | null; submitted: number | null; unguarded: number | null }>().catch(() => null);
    out.push({
      id: q.id, title: q.title, status: q.status, round: q.rounds,
      open: control?.open === 0 ? false : !!q.open,
      gateMode: control?.gate_mode ?? null,
      started: counts?.started ?? 0, submitted: counts?.submitted ?? 0, withoutGuard: counts?.unguarded ?? 0,
    });
  }
  return json({ quizzes: out });
}

// POST /api/admin/exam-gate {quizId, gate?: "enforce"|"warn"|"off", open?: boolean}: the exam-night switch,
// per quiz. Closing stops new attempts and leaves the ones already in progress alone.
export async function handleAdminExamGate(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  // The exam schema owns exam_control and the unguarded column; make sure they exist before writing.
  await ensureExamSchema(db);
  const body = await request.json().catch(() => null) as { quizId?: unknown; gate?: unknown; open?: unknown } | null;
  const quizId = typeof body?.quizId === 'string' && /^[0-9a-f-]{36}$/.test(body.quizId) ? body.quizId : '';
  const gate = body?.gate === 'enforce' || body?.gate === 'warn' || body?.gate === 'off' ? body.gate : null;
  const open = typeof body?.open === 'boolean' ? body.open : null;
  if (!quizId || (!gate && open === null)) return json({ error: 'bad_request' }, 400);
  const quiz = await db.prepare('SELECT id, open FROM quizzes WHERE id = ?').bind(quizId).first<{ id: string; open: number }>().catch(() => null);
  if (!quiz) return json({ error: 'no_quiz' }, 404);
  const by = await staffIdentity(request, db, now);
  await db.prepare('INSERT INTO exam_control (quiz_id, gate_mode, open, at, by) VALUES (?, ?, ?, ?, ?) ON CONFLICT(quiz_id) DO UPDATE SET gate_mode = COALESCE(excluded.gate_mode, exam_control.gate_mode), open = COALESCE(excluded.open, exam_control.open), at = excluded.at, by = excluded.by')
    .bind(quizId, gate, open === null ? null : (open ? 1 : 0), now, by).run();
  if (open !== null) await db.prepare('UPDATE quizzes SET open = ? WHERE id = ?').bind(open ? 1 : 0, quizId).run();
  const after = await db.prepare('SELECT gate_mode, open FROM exam_control WHERE quiz_id = ?').bind(quizId).first<{ gate_mode: string | null; open: number | null }>();
  return json({ ok: true, quizId, gateMode: after?.gate_mode ?? null, open: after?.open === 0 ? false : !!quiz.open });
}

// GET /api/admin/visits: how many different players opened the site each day, and each player's visit streak.
// Read from visit_days, which /api/visit writes with the server's own Cairo day.
export async function handleAdminVisits(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureSchema(db);
  const DAY = 86400_000;
  const today = cairoDay(now);
  // The identity columns are added lazily by the Google path, so the owner view must not assume they are
  // there: add them here too, and read them only once they exist.
  await db.prepare('ALTER TABLE players ADD COLUMN email TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('ALTER TABLE players ADD COLUMN name TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('ALTER TABLE players ADD COLUMN provider TEXT').run().then(() => undefined, () => undefined);
  await ensureSourceSchema(db);
  const [visits, nicks] = await Promise.all([
    db.prepare('SELECT player_id, day FROM visit_days ORDER BY player_id, day').all<{ player_id: string; day: string }>().catch(() => ({ results: [] })),
    db.prepare('SELECT id, nick, email, name, provider, source, source_inferred, created FROM players').all<{ id: string; nick: string; email: string | null; name: string | null; provider: string | null; source: string | null; source_inferred: number | null; created: number }>().catch(() => ({ results: [] })),
  ]);
  const nickOf = new Map((nicks.results ?? []).map((r) => [r.id, r.nick]));
  const emailOf = new Map((nicks.results ?? []).map((r) => [r.id, { email: r.email, name: r.name, provider: r.provider, source: r.source, sourceInferred: r.source_inferred === 1 }]));
  const perPlayer = new Map<string, string[]>();
  const perDay = new Map<string, number>();
  for (const r of visits.results ?? []) {
    if (!r?.player_id || !r?.day) continue;
    const list = perPlayer.get(r.player_id);
    if (list) { if (list[list.length - 1] !== r.day) list.push(r.day); } else perPlayer.set(r.player_id, [r.day]);
    perDay.set(r.day, (perDay.get(r.day) ?? 0) + 1);
  }
  const at = (d: string) => Date.parse(`${d}T00:00:00Z`);
  // Only players who still have an account are listed by name: the rest are browsers from before accounts existed.
  const named = [...perPlayer.entries()].filter(([id]) => nickOf.has(id));
  const players = named.map(([id, days]) => {
    let best = 0; let run = 0; let prev = 0;
    for (const d of days) { const t = at(d); run = prev && t - prev === DAY ? run + 1 : 1; if (run > best) best = run; prev = t; }
    const last = days[days.length - 1];
    const current = at(today) - at(last) <= DAY ? run : 0;
    const who = emailOf.get(id);
    return { id, nick: nickOf.get(id) as string, email: who?.email ?? null, name: who?.name ?? null, provider: who?.provider ?? null, source: who?.source ?? null, sourceInferred: who?.sourceInferred ?? false, days: days.length, current, best, last };
  }).sort((a, b) => b.current - a.current || b.best - a.best || b.days - a.days);
  // Page tracking: what gets opened most, where people stop, and the last session of each named player.
  const since = now - 30 * DAY;
  const [topPages, exits, recent] = await Promise.all([
    db.prepare('SELECT path, COUNT(*) AS views FROM page_views WHERE at >= ? GROUP BY path ORDER BY views DESC LIMIT 10').bind(since).all<{ path: string; views: number }>().catch(() => ({ results: [] })),
    db.prepare('SELECT path, COUNT(*) AS stops FROM (SELECT browser, player, path, at, LAG(at) OVER (PARTITION BY COALESCE(player, browser) ORDER BY at) AS prev FROM page_views WHERE at >= ?) WHERE prev IS NULL OR at - prev > 1800000 GROUP BY path ORDER BY stops DESC LIMIT 6').bind(since).all<{ path: string; stops: number }>().catch(() => ({ results: [] })),
    db.prepare('SELECT player, path, ms, at FROM page_views WHERE player IS NOT NULL AND at >= ? ORDER BY at DESC LIMIT 800').bind(since).all<{ player: string; path: string; ms: number; at: number }>().catch(() => ({ results: [] })),
  ]);
  // The last session of each player: their newest rows, walking back until a gap longer than 30 minutes.
  const lastSession = new Map<string, { path: string; ms: number; at: number }[]>();
  for (const r of recent.results ?? []) {
    const list = lastSession.get(r.player);
    if (!list) { lastSession.set(r.player, [{ path: r.path, ms: r.ms, at: r.at }]); continue; }
    if (list[list.length - 1].at - r.at > 1800000) continue; // an older session: ignore
    if (list.length < 8) list.push({ path: r.path, ms: r.ms, at: r.at });
  }
  const playerPages: Record<string, { path: string; ms: number }[]> = {};
  for (const [id, list] of lastSession) playerPages[id] = list.reverse().map((x) => ({ path: x.path, ms: x.ms }));
  const series: { day: string; players: number }[] = [];
  for (let i = 13; i >= 0; i--) { const d = cairoDay(now - i * DAY); series.push({ day: d, players: perDay.get(d) ?? 0 }); }
  return json({ today, todayPlayers: perDay.get(today) ?? 0, totalPlayers: perPlayer.size, withAccount: named.length, series, players: players.slice(0, 25), topPages: topPages.results ?? [], exits: exits.results ?? [], playerPages });
}

// GET /api/admin/sources: how many accounts came from the site and how many from the app, lifetime and per
// day, with the backfilled (inferred) rows counted separately so the numbers are never overstated.
export async function handleAdminSources(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  try {
    const counts = await sourceCounts(db, now);
    return new Response(JSON.stringify(counts), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  } catch (e) {
    // Owner-only endpoint: say what failed instead of a bare 500, so the dashboard can show it.
    return new Response(JSON.stringify({ error: 'server_error', detail: String(e).slice(0, 300) }), { status: 500, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
  }
}
