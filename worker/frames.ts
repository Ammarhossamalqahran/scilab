import type { D1Database } from './types';

// Server-checked frames, phase 1: frames that come from game scores are earned on the server, when a
// verified score is accepted, and kept in earned_frames (the monthly purge wipes scores, not this table).
// Streak frames (phase 2) come from visit days the server records itself, one per player per Cairo calendar day.
export const SCORE_RULES: Record<string, { mode: string; min: number }> = {
  score50: { mode: 'sprint60', min: 50 },
  score100: { mode: 'sprint60', min: 100 },
  doctor: { mode: 'sprint60', min: 120 },
  tface: { mode: 'tf', min: 70 },
  deptmaster: { mode: 'dept', min: 100 },
  survivor: { mode: 'survival', min: 150 },
};
// Challenge frames: 3 milestones per challenge, earned only by reaching the score inside that challenge (the server decides, permanent).
// Existing score frames above stay as they are. The numbers are a first guess from the scoring rules, not from real play data.
export const CHALLENGE_TIERS: Record<string, [number, number, number]> = { sprint60: [160, 220, 300], tf: [120, 170, 230], dept: [160, 220, 300], survival: [250, 350, 500] };
export const CHALLENGE_PREFIX: Record<string, string> = { sprint60: 'sp60', tf: 'tf', dept: 'dept', survival: 'surv' };
for (const [mode, mins] of Object.entries(CHALLENGE_TIERS)) mins.forEach((min, i) => { SCORE_RULES[`${CHALLENGE_PREFIX[mode]}-${i + 1}`] = { mode, min }; });
export const ALL_MODES = ['sprint60', 'tf', 'dept', 'survival'];
export const STREAK_RULES: Record<string, number> = { streak7: 7, streak14: 14, streak30: 30, streak60: 60 }; // best run of visit days, recorded by the server (phase 2)
// 'birthday' is the founder's-birthday gift (worker/birthday.ts): the server grants it when the account
// presses the claim button on the day, and nothing else can hand it out. It is in this list so it may be
// worn once granted, and only then.
export const SERVER_FRAMES = [...Object.keys(SCORE_RULES), 'allround', ...Object.keys(STREAK_RULES), 'birthday']; // frames the server decides
export const OWNER_ONLY = ['rank1-month', 'rank1-x3'];

let ready: Promise<void> | null = null;
export function ensureFrameSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // Three CREATE statements plus four backfill inserts ran on every cold isolate, and the backfill was
    // only ever needed once. One probe answers "already set up"; if it cannot answer, the full setup below
    // runs exactly as before.
    const probe = await db.prepare(
      "SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'player_modes') AS modes_tbl, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'visit_days') AS days_tbl",
    ).first<{ modes_tbl: number; days_tbl: number }>().catch(() => null);
    if (probe && probe.modes_tbl > 0 && probe.days_tbl > 0) return;
    await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS earned_frames (player_id TEXT NOT NULL, frame TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, frame))'),
    db.prepare('CREATE TABLE IF NOT EXISTS visit_days (player_id TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (player_id, day))'),
    db.prepare('CREATE TABLE IF NOT EXISTS player_modes (player_id TEXT NOT NULL, mode TEXT NOT NULL, PRIMARY KEY (player_id, mode))'),
    ]);
    {
    // One-off backfill from the scores that exist now (verified rows only). Safe to repeat: INSERT OR IGNORE.
    const stmts = Object.entries(SCORE_RULES).map(([frame, r]) =>
      db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT player_id, ?, MIN(at) FROM scores WHERE mode = ? AND score >= ? GROUP BY player_id').bind(frame, r.mode, r.min));
    stmts.push(db.prepare('INSERT OR IGNORE INTO player_modes (player_id, mode) SELECT DISTINCT player_id, mode FROM scores'));
    stmts.push(db.prepare("INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT player_id, 'allround', ? FROM player_modes GROUP BY player_id HAVING COUNT(*) >= 4").bind(Date.now()));
    await db.batch(stmts);
    }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// Called after a score was accepted by the server.
export async function awardFrames(db: D1Database, player: string, mode: string, score: number, now: number): Promise<string[]> {
  await ensureFrameSchema(db);
  const won = Object.entries(SCORE_RULES).filter(([, r]) => r.mode === mode && score >= r.min).map(([f]) => f);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO player_modes (player_id, mode) VALUES (?, ?)').bind(player, mode),
    ...won.map((f) => db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) VALUES (?, ?, ?)').bind(player, f, now)),
    db.prepare("INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT player_id, 'allround', ? FROM player_modes WHERE player_id = ? GROUP BY player_id HAVING COUNT(*) >= 4").bind(now, player),
  ]);
  return won;
}

export async function earnedList(db: D1Database, player: string): Promise<string[]> {
  await ensureFrameSchema(db);
  const rows = await db.prepare('SELECT frame FROM earned_frames WHERE player_id = ?').bind(player).all<{ frame: string }>();
  return (rows.results ?? []).map((r) => r.frame);
}

// May this player wear this frame? gold: always. Owner: every frame. Every other frame: only if earned on the server.
export async function canWear(db: D1Database, player: string, owner: number | null, frame: string): Promise<boolean> {
  if (frame === 'gold') return true;
  if (owner === 1) return true;
  if (OWNER_ONLY.includes(frame)) return false;
  if (SERVER_FRAMES.includes(frame)) return (await earnedList(db, player)).includes(frame);
  return false;
}

// What other people see: a server-decided frame that the player has not earned shows as the plain gold ring.
export async function shownFrames<T extends { id?: string; frame: string | null; owner: number | null }>(db: D1Database, rows: T[]): Promise<void> {
  const need = rows.filter((r) => r.frame && SERVER_FRAMES.includes(r.frame) && r.owner !== 1 && r.id);
  if (!need.length) return;
  await ensureFrameSchema(db);
  const ids = [...new Set(need.map((r) => r.id as string))];
  const got = await db.prepare(`SELECT player_id, frame FROM earned_frames WHERE player_id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<{ player_id: string; frame: string }>();
  const have = new Set((got.results ?? []).map((g) => `${g.player_id}:${g.frame}`));
  for (const r of need) if (!have.has(`${r.id}:${r.frame}`)) r.frame = 'gold';
}

// ---- Visit days (phase 2) ----
export const cairoDay = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' }); // YYYY-MM-DD
const dayNum = (d: string) => Math.round(Date.parse(`${d}T00:00:00Z`) / 86400_000);
// days: any order. current = run that ends today or yesterday, best = longest run ever.
export function streakOf(days: string[], today: string): { streak: number; best: number } {
  const n = [...new Set(days)].map(dayNum).sort((a, b) => a - b);
  let best = 0, run = 0, prev = -1e9;
  for (const x of n) { run = x === prev + 1 ? run + 1 : 1; prev = x; if (run > best) best = run; }
  const t = dayNum(today); const last = n[n.length - 1];
  let streak = 0;
  if (last !== undefined && last >= t - 1) { streak = 1; for (let i = n.length - 2; i >= 0 && n[i] === n[i + 1] - 1; i--) streak++; }
  return { streak, best };
}
export async function recordVisit(db: D1Database, player: string, now: number): Promise<{ streak: number; best: number; earned: string[] }> {
  await ensureFrameSchema(db);
  const today = cairoDay(now);
  await db.prepare('INSERT OR IGNORE INTO visit_days (player_id, day) VALUES (?, ?)').bind(player, today).run();
  const rows = await db.prepare('SELECT day FROM visit_days WHERE player_id = ?').bind(player).all<{ day: string }>();
  const { streak, best } = streakOf((rows.results ?? []).map((r) => r.day), today);
  const won = Object.entries(STREAK_RULES).filter(([, min]) => best >= min).map(([f]) => f);
  if (won.length) await db.batch(won.map((f) => db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) VALUES (?, ?, ?)').bind(player, f, now)));
  return { streak, best, earned: await earnedList(db, player) };
}
