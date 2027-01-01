import type { D1Database } from './types';
import { requireSession } from './session';

// Badges and titles. A badge is a deed done once and never lost; a title is a label beside the name, offered
// only when its condition is met, and the player wears one of the ones open to him. Neither is a frame: the
// frame is the ring around the picture and keeps its own conditions in frames.ts. A badge and a title may
// share a threshold on purpose; they are different displays and never share a row.
//
// Everything is decided here, from counters the server keeps itself. A client never claims an award: it says
// who it is (with a session), and the server decides what that has earned.
const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type Counters = {
  rounds: number; bestScore: number; bestStreak: number;
  exams: number; examAnswers: number;
  specimens: number; days: number; streak: number; nights: number; asks: number;
};

// The catalogue. Names and numbers of the site's own six are kept exactly as they were, so nothing anybody
// already earned changes meaning; the rest are the additions.
const BADGES: { id: string; name_ar: string; how_ar: string; has: (c: Counters) => boolean }[] = [
  { id: 'first_round', name_ar: 'أول شريحة', how_ar: 'خلّصت أول جولة في التحدي.', has: (c) => c.rounds >= 1 },
  { id: 'eagle_eye', name_ar: 'عين صقر', how_ar: 'جبت 100 في جولة تحدي.', has: (c) => c.bestScore >= 100 },
  { id: 'on_fire', name_ar: 'ولعت', how_ar: 'جاوبت 8 صح ورا بعض.', has: (c) => c.bestStreak >= 8 },
  { id: 'regular', name_ar: 'مواظب', how_ar: 'لعبت 10 جولات تحدي.', has: (c) => c.rounds >= 10 },
  { id: 'card_master', name_ar: 'سيد الكروت', how_ar: 'خلّصت 20 فلاش كارد.', has: () => false },
  { id: 'exam_diligent', name_ar: 'مجتهد الامتحان', how_ar: 'جاوبت 50 سؤال في الامتحانات.', has: (c) => c.examAnswers >= 50 },
  { id: 'first_specimen', name_ar: 'أول عينة', how_ar: 'ذاكرت أول عينة.', has: (c) => c.specimens >= 1 },
  { id: 'week_streak', name_ar: 'أسبوع متواصل', how_ar: 'دخلت 7 أيام ورا بعض.', has: (c) => c.streak >= 7 },
  { id: 'month_streak', name_ar: 'شهر كامل', how_ar: 'دخلت 30 يوم ورا بعض.', has: (c) => c.streak >= 30 },
  { id: 'hundred_specimens', name_ar: 'مية عينة', how_ar: 'ذاكرت 100 عينة.', has: (c) => c.specimens >= 100 },
  { id: 'first_exam', name_ar: 'أول امتحان كمّلته', how_ar: 'سلّمت أول امتحان.', has: (c) => c.exams >= 1 },
  { id: 'first_ask', name_ar: 'أول سؤال للمساعد', how_ar: 'سألت المساعد أول سؤال.', has: (c) => c.asks >= 1 },
  { id: 'five_nights', name_ar: 'مذاكرة بعد نص الليل خمس مرات', how_ar: 'ذاكرت بعد نص الليل في خمس ليالي.', has: (c) => c.nights >= 5 },
];

// A title nobody earns by playing: the founder's-birthday gift, granted only by pressing the claim button on
// the day (worker/birthday.ts). has() is false so the counter pass can never hand it out by accident; the
// claim writes the player_titles row itself, and the title is worn like any other once that row exists.
const TITLES: { id: string; name_ar: string; how_ar: string; has: (c: Counters) => boolean }[] = [
  { id: 'birthday_guest', name_ar: 'ضيف عيد الميلاد', how_ar: 'استلمت هدية عيد ميلاد مؤسس مجهرك.', has: () => false },
  { id: 'science_student', name_ar: 'طالب علوم', how_ar: 'لكل واحد عنده حساب.', has: () => true },
  { id: 'sharp_eye', name_ar: 'عين حادة', how_ar: 'جبت 50 في جولة التحدي.', has: (c) => c.bestScore >= 50 },
  { id: 'lab_pro', name_ar: 'محترف معمل', how_ar: 'جبت 100 في جولة التحدي.', has: (c) => c.bestScore >= 100 },
  { id: 'beat_doctor', name_ar: 'غلبت الدكتور', how_ar: 'جبت 120 أو أكتر في جولة.', has: (c) => c.bestScore >= 120 },
  // These two name a game mode, and a round does not carry one yet: the server cannot tell which mode was
  // played, so they stay closed rather than being handed out for the wrong round.
  { id: 'section_master', name_ar: 'سيد الأقسام', how_ar: 'جبت 100 في تبع أنهي قسم.', has: () => false },
  { id: 'survivor', name_ar: 'الناجي', how_ar: 'جبت 150 في البقاء.', has: () => false },
];

let ready: Promise<void> | null = null;
export function ensureSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS badges (id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, how_ar TEXT NOT NULL)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS player_badges (player TEXT NOT NULL, badge_id TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (player, badge_id))').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS titles (id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, how_ar TEXT NOT NULL)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS player_titles (player TEXT NOT NULL, title_id TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (player, title_id))').run();
    // What the server can count for itself. One row per player per Cairo day, with the hour it was seen.
    await db.prepare('CREATE TABLE IF NOT EXISTS player_days (player TEXT NOT NULL, day TEXT NOT NULL, hour INTEGER NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (player, day))').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS assistant_asks (player TEXT NOT NULL, at INTEGER NOT NULL)').run();
    // A challenge round is keyed to an address, so the player is recorded here when the caller says who it is.
    await db.prepare('CREATE TABLE IF NOT EXISTS challenge_players (round_id TEXT NOT NULL, player TEXT NOT NULL, score INTEGER NOT NULL, best INTEGER NOT NULL, finished INTEGER, at INTEGER NOT NULL, PRIMARY KEY (round_id, player))').run();
    await db.prepare('ALTER TABLE players ADD COLUMN title_id TEXT').run().then(() => undefined, () => undefined);
    for (const b of BADGES) await db.prepare('INSERT OR REPLACE INTO badges (id, name_ar, how_ar) VALUES (?, ?, ?)').bind(b.id, b.name_ar, b.how_ar).run();
    for (const t of TITLES) await db.prepare('INSERT OR REPLACE INTO titles (id, name_ar, how_ar) VALUES (?, ?, ?)').bind(t.id, t.name_ar, t.how_ar).run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const DAY_MS = 86400_000;
const cairo = (now: number) => {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date(now));
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) % 24 };
  } catch {
    const d = new Date(now + 2 * 3600_000);
    return { day: d.toISOString().slice(0, 10), hour: d.getUTCHours() };
  }
};

export async function counters(db: D1Database, player: string): Promise<Counters> {
  const out: Counters = { rounds: 0, bestScore: 0, bestStreak: 0, exams: 0, examAnswers: 0, specimens: 0, days: 0, streak: 0, nights: 0, asks: 0 };
  try {
    const r = await db.prepare('SELECT COUNT(*) AS n, MAX(score) AS s, MAX(best) AS b FROM challenge_players WHERE player = ?').bind(player).first<{ n: number; s: number | null; b: number | null }>();
    out.rounds = r?.n ?? 0; out.bestScore = r?.s ?? 0; out.bestStreak = r?.b ?? 0;
  } catch { /* table missing on a fresh database */ }
  try {
    const e = await db.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS t FROM quiz_attempts WHERE account_id = ? AND submitted IS NOT NULL').bind(player).first<{ n: number; t: number }>();
    out.exams = e?.n ?? 0; out.examAnswers = e?.t ?? 0;
  } catch { /* the exam tables may not exist yet */ }
  try {
    const p = await db.prepare('SELECT data FROM player_progress WHERE player = ?').bind(player).first<{ data: string }>();
    if (p?.data) out.specimens = Object.keys(JSON.parse(p.data) as Record<string, unknown>).length;
  } catch { /* no progress yet */ }
  try {
    out.asks = (await db.prepare('SELECT COUNT(*) AS n FROM assistant_asks WHERE player = ?').bind(player).first<{ n: number }>())?.n ?? 0;
  } catch { /* no questions yet */ }
  try {
    const rows = await db.prepare('SELECT day, hour FROM player_days WHERE player = ? ORDER BY day DESC LIMIT 400').bind(player).all<{ day: string; hour: number }>();
    const list = rows.results ?? [];
    out.days = list.length;
    out.nights = new Set(list.filter((r) => r.hour >= 22 || r.hour < 4).map((r) => r.day)).size;
    // Consecutive days ending today or yesterday: a streak that lapsed yesterday is over, but a day that has
    // not been seen yet today must not read as a broken streak.
    const days = new Set(list.map((r) => r.day));
    const today = cairo(Date.now()).day;
    let cursor = days.has(today) ? today : shiftDay(today, -1);
    let streak = 0;
    while (days.has(cursor) && streak < 400) { streak += 1; cursor = shiftDay(cursor, -1); }
    out.streak = streak;
  } catch { /* no days recorded yet */ }
  return out;
}

function shiftDay(day: string, delta: number): string {
  const t = Date.parse(`${day}T00:00:00Z`) + delta * DAY_MS;
  return new Date(t).toISOString().slice(0, 10);
}

// One pass: whatever the counters say is earned, and the titles those counters open. Insert-once, so running
// this on every event costs a few reads and never takes anything away.
export async function evaluate(db: D1Database, player: string, now = Date.now()): Promise<void> {
  if (!/^[0-9a-f-]{36}$/.test(player)) return;
  try {
    await ensureSchema(db);
    const c = await counters(db, player);
    for (const b of BADGES) {
      if (!b.has(c)) continue;
      const r = await db.prepare('INSERT OR IGNORE INTO player_badges (player, badge_id, earned_at) VALUES (?, ?, ?)').bind(player, b.id, now).run();
      if (r.meta.changes) { /* newly earned; nothing else to do, the read below recomputes everything */ }
    }
    for (const t of TITLES) {
      if (!t.has(c)) continue;
      await db.prepare('INSERT OR IGNORE INTO player_titles (player, title_id, earned_at) VALUES (?, ?, ?)').bind(player, t.id, now).run();
    }
  } catch { /* an award is never allowed to break the action that earned it */ }
}

// The day's heartbeat: one row per Cairo day per player, and the hour it was first seen. This is what makes a
// streak and a night countable at all, because nothing else on the site records a day.
export async function heartbeat(db: D1Database, player: string, now = Date.now()): Promise<void> {
  try {
    await ensureSchema(db);
    const { day, hour } = cairo(now);
    await db.prepare('INSERT OR IGNORE INTO player_days (player, day, hour, created) VALUES (?, ?, ?, ?)').bind(player, day, hour, now).run();
    await evaluate(db, player, now);
  } catch { /* ignore */ }
}

export async function noteAsk(db: D1Database, player: string, now = Date.now()): Promise<void> {
  try {
    await ensureSchema(db);
    await db.prepare('INSERT INTO assistant_asks (player, at) VALUES (?, ?)').bind(player, now).run();
    await evaluate(db, player, now);
  } catch { /* ignore */ }
}

export async function noteRound(db: D1Database, player: string, roundId: string, score: number, best: number, finished: number | null, now = Date.now()): Promise<void> {
  try {
    await ensureSchema(db);
    await db.prepare('INSERT INTO challenge_players (round_id, player, score, best, finished, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(round_id, player) DO UPDATE SET score = MAX(score, excluded.score), best = MAX(best, excluded.best), finished = COALESCE(excluded.finished, finished)')
      .bind(roundId, player, score, best, finished, now).run();
    await evaluate(db, player, now);
  } catch { /* ignore */ }
}

// GET /api/me/achievements?player=ID -> the whole catalogue with what this player has.
// POST /api/me/title {player, title} -> wear one title that is open to that player.
// POST /api/me/heartbeat {player} -> one row for today, and anything it earns.
export async function handleAchievements(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureSchema(db);

  if (url.pathname === '/api/me/achievements' && request.method === 'GET') {
    const player = url.searchParams.get('player') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(player)) return ok({ error: 'bad_request' }, 400);
    const earned = await db.prepare('SELECT badge_id, earned_at FROM player_badges WHERE player = ?').bind(player).all<{ badge_id: string; earned_at: number }>();
    const have = new Map((earned.results ?? []).map((r) => [r.badge_id, r.earned_at]));
    const chosen = await db.prepare('SELECT title_id FROM players WHERE id = ?').bind(player).first<{ title_id: string | null }>().catch(() => null);
    const open = new Set((await db.prepare('SELECT title_id FROM player_titles WHERE player = ?').bind(player).all<{ title_id: string }>()).results?.map((r) => r.title_id) ?? []);
    return ok({
      badges: BADGES.map((b) => ({ id: b.id, name: b.name_ar, how: b.how_ar, earned_at: have.get(b.id) ?? null })),
      titles: TITLES.map((t) => ({ id: t.id, name: t.name_ar, how: t.how_ar, open: open.has(t.id), chosen: chosen?.title_id === t.id })),
    });
  }

  if (url.pathname === '/api/me/heartbeat' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as { player?: unknown } | null;
    const player = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';
    if (!player) return ok({ error: 'bad_request' }, 400);
    const auth = await requireSession(request, db, player, now);
    if ('response' in auth) return auth.response;
    await heartbeat(db, auth.player, now);
    return ok({ ok: true, day: cairo(now).day });
  }

  if (url.pathname === '/api/me/title' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as { player?: unknown; title?: unknown } | null;
    const player = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';
    const title = typeof body?.title === 'string' ? body.title : '';
    if (!player || !title) return ok({ error: 'bad_request' }, 400);
    // The session is the only proof this is the player's own account: a title is worn in front of other people.
    const auth = await requireSession(request, db, player, now);
    if ('response' in auth) return auth.response;
    const isOpen = await db.prepare('SELECT 1 AS x FROM player_titles WHERE player = ? AND title_id = ?').bind(auth.player, title).first<{ x: number }>();
    if (!isOpen) return ok({ error: 'title_locked' }, 403);
    await db.prepare('UPDATE players SET title_id = ? WHERE id = ?').bind(title, auth.player).run();
    return ok({ ok: true, title });
  }

  return ok({ error: 'not_found' }, 404);
}
