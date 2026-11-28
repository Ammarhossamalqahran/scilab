import type { D1Database } from './types';

// Server-checked frames, phase 1: frames that come from game scores are earned on the server, when a
// verified score is accepted, and kept in earned_frames (the monthly purge wipes scores, not this table).
// Streak frames cannot be proven yet (phase 2 records visit days on the server); until then they stay as before.
export const SCORE_RULES: Record<string, { mode: string; min: number }> = {
  score50: { mode: 'sprint60', min: 50 },
  score100: { mode: 'sprint60', min: 100 },
  doctor: { mode: 'sprint60', min: 120 },
  tface: { mode: 'tf', min: 70 },
  deptmaster: { mode: 'dept', min: 100 },
  survivor: { mode: 'survival', min: 150 },
};
export const ALL_MODES = ['sprint60', 'tf', 'dept', 'survival'];
export const SERVER_FRAMES = [...Object.keys(SCORE_RULES), 'allround']; // frames the server decides
export const STREAK_FRAMES = ['streak7', 'streak14', 'streak30', 'streak60']; // not verifiable yet (phase 2)
export const OWNER_ONLY = ['rank1-month', 'rank1-x3'];

let ready: Promise<void> | null = null;
export function ensureFrameSchema(db: D1Database): Promise<void> {
  ready ??= db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS earned_frames (player_id TEXT NOT NULL, frame TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (player_id, frame))'),
    db.prepare('CREATE TABLE IF NOT EXISTS player_modes (player_id TEXT NOT NULL, mode TEXT NOT NULL, PRIMARY KEY (player_id, mode))'),
  ]).then(async () => {
    // One-off backfill from the scores that exist now (verified rows only). Safe to repeat: INSERT OR IGNORE.
    const stmts = Object.entries(SCORE_RULES).map(([frame, r]) =>
      db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT player_id, ?, MIN(at) FROM scores WHERE mode = ? AND score >= ? GROUP BY player_id').bind(frame, r.mode, r.min));
    stmts.push(db.prepare('INSERT OR IGNORE INTO player_modes (player_id, mode) SELECT DISTINCT player_id, mode FROM scores'));
    stmts.push(db.prepare("INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT player_id, 'allround', ? FROM player_modes GROUP BY player_id HAVING COUNT(*) >= 4").bind(Date.now()));
    await db.batch(stmts);
  }).catch((e) => { ready = null; throw e; });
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

// May this player wear this frame? gold: always. Owner: every frame. Server frames: only if earned. Streak: unchanged for now.
export async function canWear(db: D1Database, player: string, owner: number | null, frame: string): Promise<boolean> {
  if (frame === 'gold') return true;
  if (owner === 1) return true;
  if (OWNER_ONLY.includes(frame)) return false;
  if (SERVER_FRAMES.includes(frame)) return (await earnedList(db, player)).includes(frame);
  return STREAK_FRAMES.includes(frame);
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
