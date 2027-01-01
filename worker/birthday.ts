import type { D1Database } from './types';
import { requireSession, sessionPlayer } from './session';
import { cairoDay } from './frames';

// The founder's birthday, 10 January. One day only: a banner anybody signed in can see, and a gift anybody
// signed in can claim that day - a frame and a title, free, claimed by pressing a button. The claim is
// idempotent (one per account, pressing twice grants once) and refused outside the day, in Cairo time.
//
// Nothing here changes what anybody already has: the frame is added to the list the server decides, and the
// title is added to the catalogue, so an account that does not press the button ends the day with exactly
// what it had. The copy is student-facing only.
export const BIRTHDAY_DAY = '2027-01-10';
export const BIRTHDAY_FRAME = 'birthday';
export const BIRTHDAY_TITLE = 'birthday_guest';
export const BIRTHDAY_LABEL_AR = 'عيد ميلاد مؤسس مجهرك';
export const BIRTHDAY_LABEL_EN = "Mijharak founder's birthday";
// The gift, in the same shape as every other title: an id, an Arabic name and the line that says how it was
// earned. The frame's name is drawn by the client; the server only decides whether it may be worn.
export const BIRTHDAY_TITLE_AR = 'ضيف عيد الميلاد';
export const BIRTHDAY_TITLE_HOW_AR = 'استلمت هدية عيد ميلاد مؤسس مجهرك.';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
export function ensureBirthdaySchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // The probe asks for the column this setup adds, not just for the table: a probe that stops at the table
    // reports "already done" on a database built before the column, and the column then never arrives.
    const has = await db.prepare("SELECT COUNT(*) AS n FROM pragma_table_info('birthday_claims') WHERE name = 'frame'").first<{ n: number }>().catch(() => null);
    if (has && has.n > 0) return;
    await db.prepare('CREATE TABLE IF NOT EXISTS birthday_claims (player TEXT PRIMARY KEY, at INTEGER NOT NULL)').run();
    // Which gift a row granted. One row per account is the idempotency; the column is the record of what it got.
    await db.prepare('ALTER TABLE birthday_claims ADD COLUMN frame TEXT').run().then(() => undefined, (e) => console.error('birthday_schema_frame', e instanceof Error ? e.message : 'unknown'));
    await db.prepare('ALTER TABLE birthday_claims ADD COLUMN title TEXT').run().then(() => undefined, (e) => console.error('birthday_schema_title', e instanceof Error ? e.message : 'unknown'));
    await db.prepare('CREATE INDEX IF NOT EXISTS birthday_claims_at ON birthday_claims (at)').run().catch(() => undefined);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// Is today the day, in Cairo? The server's clock decides, never the client's.
export const isBirthday = (now: number) => cairoDay(now) === BIRTHDAY_DAY;

type Claim = { at: number; frame: string | null; title: string | null };
async function claimOf(db: D1Database, player: string): Promise<Claim | null> {
  await ensureBirthdaySchema(db);
  const row = await db.prepare('SELECT at, frame, title FROM birthday_claims WHERE player = ?').bind(player).first<Claim>();
  return row ?? null;
}

export async function handleBirthday(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  // GET /api/birthday: what the banner needs. Signed in only, like everything else a student sees.
  if (url.pathname === '/api/birthday' && request.method === 'GET') {
    const player = await sessionPlayer(request, db, now).catch(() => null);
    if (!player) return json({ error: 'no_session' }, 401);
    const claim = await claimOf(db, player);
    return json({
      active: isBirthday(now),
      date: BIRTHDAY_DAY,
      today: cairoDay(now),
      labelAr: BIRTHDAY_LABEL_AR,
      labelEn: BIRTHDAY_LABEL_EN,
      frame: BIRTHDAY_FRAME,
      title: { id: BIRTHDAY_TITLE, nameAr: BIRTHDAY_TITLE_AR, howAr: BIRTHDAY_TITLE_HOW_AR },
      claimed: !!claim,
      canClaim: isBirthday(now) && !claim,
      claimedAt: claim?.at ?? null,
    });
  }

  // POST /api/birthday/claim: one per account, that day only. Pressing it twice is not an error: the second
  // answer says the gift is already yours and grants nothing again.
  if (url.pathname === '/api/birthday/claim' && request.method === 'POST') {
    const auth = await requireSession(request, db, undefined, now);
    if ('response' in auth) return auth.response;
    await ensureBirthdaySchema(db);
    const existing = await claimOf(db, auth.player);
    if (existing) return json({ ok: true, granted: false, already: true, frame: existing.frame ?? BIRTHDAY_FRAME, title: existing.title ?? BIRTHDAY_TITLE, claimedAt: existing.at });
    if (!isBirthday(now)) return json({ ok: false, error: 'not_today', date: BIRTHDAY_DAY, today: cairoDay(now) }, 403);
    // The frame goes into the same table every earned frame lives in, and the title into the same one every
    // open title lives in, so both are worn and shown exactly like anything else earned.
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO birthday_claims (player, at, frame, title) VALUES (?, ?, ?, ?)').bind(auth.player, now, BIRTHDAY_FRAME, BIRTHDAY_TITLE),
      db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) VALUES (?, ?, ?)').bind(auth.player, BIRTHDAY_FRAME, now),
      db.prepare('INSERT OR IGNORE INTO player_titles (player, title_id, earned_at) VALUES (?, ?, ?)').bind(auth.player, BIRTHDAY_TITLE, now),
    ]).catch((e) => { throw e; });
    return json({ ok: true, granted: true, already: false, frame: BIRTHDAY_FRAME, title: BIRTHDAY_TITLE, claimedAt: now });
  }

  return json({ error: 'not_found' }, 404);
}

// For the owner's panel: how many accounts claimed it, and when the last one did.
export async function birthdayCount(db: D1Database): Promise<{ claims: number; lastAt: number | null }> {
  await ensureBirthdaySchema(db).catch(() => undefined);
  const row = await db.prepare('SELECT COUNT(*) AS n, MAX(at) AS lastAt FROM birthday_claims').first<{ n: number; lastAt: number | null }>().catch(() => null);
  return { claims: row?.n ?? 0, lastAt: row?.lastAt ?? null };
}
