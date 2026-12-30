import type { D1Database } from './types';
import { requireSession } from './session';

// Badges and titles. A badge is a deed done once and never lost; a title is a label beside the name, offered
// only when its condition is met, and the player picks one of the ones open to him. Neither is a frame: the
// frame is the ring around the picture and keeps its own conditions in frames.ts.
//
// Everything here is decided on the server, at events that already happen: progress saved, an exam submitted,
// a challenge round finished. The client never claims an award; it only asks what it has and picks a title.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// The catalogue. Arabic copy is the site's own register: short, plain, Egyptian. `how` is what the player reads
// to know how it is earned, so it says the deed, not the mechanism.
const BADGES: { id: string; name_ar: string; how_ar: string }[] = [
  { id: 'first_slide', name_ar: 'أول شريحة', how_ar: 'ذاكرت أول شريحة في المعمل.' },
  { id: 'ten_slides', name_ar: 'عشر شرائح', how_ar: 'ذاكرت عشر شرائح مختلفة.' },
  { id: 'fifty_slides', name_ar: 'خمسين شريحة', how_ar: 'ذاكرت خمسين شريحة مختلفة.' },
  { id: 'hundred_right', name_ar: 'مية إجابة', how_ar: 'جاوبت مية إجابة صح على الشرائح.' },
  { id: 'night_owl', name_ar: 'سهران', how_ar: 'ذاكرت بعد نص الليل.' },
  { id: 'exam_first', name_ar: 'أول امتحان', how_ar: 'سلّمت أول امتحان.' },
  { id: 'exam_three', name_ar: 'تلات امتحانات', how_ar: 'سلّمت تلات امتحانات.' },
  { id: 'challenge_first', name_ar: 'أول تحدي', how_ar: 'خلّصت أول جولة في التحدي.' },
];

// A title names the badge that opens it, so the two lists cannot drift: whatever opens a badge opens the
// title that asks for it, and a title whose badge is missing simply never opens.
const TITLES: { id: string; name_ar: string; how_ar: string; needs: string }[] = [
  { id: 'newcomer', name_ar: 'جديد', how_ar: 'من أول شريحة تذاكرها.', needs: 'first_slide' },
  { id: 'reader', name_ar: 'قارئ', how_ar: 'لما تخلص عشر شرائح.', needs: 'ten_slides' },
  { id: 'scholar', name_ar: 'باحث', how_ar: 'لما تخلص خمسين شريحة.', needs: 'fifty_slides' },
  { id: 'night_reader', name_ar: 'قارئ الليل', how_ar: 'لما تذاكر بعد نص الليل.', needs: 'night_owl' },
  { id: 'exam_ready', name_ar: 'جاهز للامتحان', how_ar: 'لما تسلّم امتحان.', needs: 'exam_first' },
  { id: 'challenger', name_ar: 'صاحب التحدي', how_ar: 'لما تخلّص جولة تحدي.', needs: 'challenge_first' },
];

let ready: Promise<void> | null = null;
function ensureSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS badges (id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, how_ar TEXT NOT NULL)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS player_badges (player TEXT NOT NULL, badge_id TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (player, badge_id))').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS titles (id TEXT PRIMARY KEY, name_ar TEXT NOT NULL, how_ar TEXT NOT NULL)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS player_titles (player TEXT NOT NULL, title_id TEXT NOT NULL, earned_at INTEGER NOT NULL, PRIMARY KEY (player, title_id))').run();
    // The one worn title lives on the player row; a database that has not been migrated yet simply has none.
    await db.prepare('ALTER TABLE players ADD COLUMN title_id TEXT').run().then(() => undefined, () => undefined);
    for (const b of BADGES) await db.prepare('INSERT OR IGNORE INTO badges (id, name_ar, how_ar) VALUES (?, ?, ?)').bind(b.id, b.name_ar, b.how_ar).run();
    for (const t of TITLES) await db.prepare('INSERT OR IGNORE INTO titles (id, name_ar, how_ar) VALUES (?, ?, ?)').bind(t.id, t.name_ar, t.how_ar).run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// One award, once. Re-earning is a no-op, and the title that badge opens is opened in the same step so a
// player never has a badge whose title is missing.
export async function award(db: D1Database, player: string, badgeId: string, now = Date.now()): Promise<boolean> {
  if (!/^[0-9a-f-]{36}$/.test(player) || !BADGES.some((b) => b.id === badgeId)) return false;
  try {
    await ensureSchema(db);
    const r = await db.prepare('INSERT OR IGNORE INTO player_badges (player, badge_id, earned_at) VALUES (?, ?, ?)').bind(player, badgeId, now).run();
    if (!r.meta.changes) return false;
    for (const t of TITLES.filter((x) => x.needs === badgeId)) {
      await db.prepare('INSERT OR IGNORE INTO player_titles (player, title_id, earned_at) VALUES (?, ?, ?)').bind(player, t.id, now).run();
    }
    return true;
  } catch { return false; }
}

// What the progress blob can prove: how many specimens have been studied, how many answers were right, and
// whether the save happened at night in Cairo. It cannot prove a streak or a daily goal: those live only in
// the browser today, so no badge claims them.
export async function awardFromProgress(db: D1Database, player: string, progress: Record<string, { right: number; wrong: number }>, now = Date.now()): Promise<void> {
  const studied = Object.keys(progress).length;
  const right = Object.values(progress).reduce((n, e) => n + (e.right || 0), 0);
  if (studied >= 1) await award(db, player, 'first_slide', now);
  if (studied >= 10) await award(db, player, 'ten_slides', now);
  if (studied >= 50) await award(db, player, 'fifty_slides', now);
  if (right >= 100) await award(db, player, 'hundred_right', now);
  const hour = cairoHour(now);
  if (hour >= 22 || hour < 4) await award(db, player, 'night_owl', now);
}

function cairoHour(now: number): number {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false }).format(new Date(now))) % 24;
  } catch { return new Date(now).getUTCHours() + 2; }
}

export async function awardExamSubmitted(db: D1Database, player: string, now = Date.now()): Promise<void> {
  try {
    const n = await db.prepare('SELECT COUNT(*) AS n FROM quiz_attempts WHERE account_id = ? AND submitted IS NOT NULL').bind(player).first<{ n: number }>();
    const count = n?.n ?? 0;
    if (count >= 1) await award(db, player, 'exam_first', now);
    if (count >= 3) await award(db, player, 'exam_three', now);
  } catch { /* a missing exam table never blocks an award elsewhere */ }
}

export async function awardChallengeFinished(db: D1Database, player: string, now = Date.now()): Promise<void> {
  await award(db, player, 'challenge_first', now);
}

// GET /api/me/achievements?player=ID -> the whole catalogue with what this player has, so the app can show
// what is still locked and how it is earned, not only what was won.
// POST /api/me/title {player, title} -> wears one title that is open to that player.
export async function handleAchievements(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureSchema(db);
  if (url.pathname === '/api/me/achievements' && request.method === 'GET') {
    const player = url.searchParams.get('player') ?? '';
    if (!/^[0-9a-f-]{36}$/.test(player)) return json({ error: 'bad_request' }, 400);
    const earned = await db.prepare('SELECT badge_id, earned_at FROM player_badges WHERE player = ?').bind(player).all<{ badge_id: string; earned_at: number }>();
    const have = new Map((earned.results ?? []).map((r) => [r.badge_id, r.earned_at]));
    const chosen = await db.prepare('SELECT title_id FROM players WHERE id = ?').bind(player).first<{ title_id: string | null }>().catch(() => null);
    const open = new Set((await db.prepare('SELECT title_id FROM player_titles WHERE player = ?').bind(player).all<{ title_id: string }>()).results?.map((r) => r.title_id) ?? []);
    return json({
      badges: BADGES.map((b) => ({ id: b.id, name: b.name_ar, how: b.how_ar, earned_at: have.get(b.id) ?? null })),
      titles: TITLES.map((t) => ({ id: t.id, name: t.name_ar, how: t.how_ar, open: open.has(t.id), chosen: chosen?.title_id === t.id })),
    });
  }

  if (url.pathname === '/api/me/title' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as { player?: unknown; title?: unknown } | null;
    const player = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';
    const title = typeof body?.title === 'string' ? body.title : '';
    if (!player || !title) return json({ error: 'bad_request' }, 400);
    // The session is the only proof that this is the player's own account: a title is worn in front of other
    // people, so it is not something anybody holding a player id may set.
    const auth = await requireSession(request, db, player, now);
    if ('response' in auth) return auth.response;
    const isOpen = await db.prepare('SELECT 1 AS x FROM player_titles WHERE player = ? AND title_id = ?').bind(auth.player, title).first<{ x: number }>();
    if (!isOpen) return json({ error: 'title_locked' }, 403);
    await db.prepare('UPDATE players SET title_id = ? WHERE id = ?').bind(title, auth.player).run();
    return json({ ok: true, title });
  }

  return json({ error: 'not_found' }, 404);
}
