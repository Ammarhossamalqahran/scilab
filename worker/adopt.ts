import type { D1Database } from './types';
import { mergeProgress, cleanProgress } from './progress';

// One-time adoption of an anonymous player's work into the Google account that signs in on the same
// browser. Rules: the old row must have no Google account attached, it must be the id this browser
// still holds, and it can be adopted once. Progress is merged per specimen (the larger count wins),
// never overwritten, so a student who studied on both keeps everything.
export async function adoptOldPlayer(db: D1Database, target: string, oldId: unknown, now = Date.now()): Promise<{ adopted: boolean; merged: number }> {
  if (typeof oldId !== 'string' || !/^[0-9a-f-]{36}$/.test(oldId) || oldId === target) return { adopted: false, merged: 0 };
  await db.prepare('ALTER TABLE players ADD COLUMN adopted_into TEXT').run().then(() => undefined, () => undefined);
  const old = await db.prepare('SELECT id, google_hash, adopted_into FROM players WHERE id = ?').bind(oldId).first<{ id: string; google_hash: string | null; adopted_into: string | null }>();
  if (!old || old.google_hash || old.adopted_into) return { adopted: false, merged: 0 };
  const me = await db.prepare('SELECT id FROM players WHERE id = ?').bind(target).first<{ id: string }>();
  if (!me) return { adopted: false, merged: 0 };

  // Claim it first: the UPDATE only succeeds once, so two sign-ins cannot both adopt the same row.
  const claimed = await db.prepare('UPDATE players SET adopted_into = ? WHERE id = ? AND adopted_into IS NULL AND google_hash IS NULL').bind(target, oldId).run() as unknown as { meta?: { changes?: number } };
  if (claimed.meta && claimed.meta.changes === 0) return { adopted: false, merged: 0 };

  let merged = 0;
  const oldRow = await db.prepare('SELECT data FROM player_progress WHERE player = ?').bind(oldId).first<{ data: string }>().catch(() => null);
  if (oldRow?.data) {
    const from = cleanProgress(JSON.parse(oldRow.data)) ?? {};
    const mineRow = await db.prepare('SELECT data FROM player_progress WHERE player = ?').bind(target).first<{ data: string }>().catch(() => null);
    let mine = {};
    try { mine = cleanProgress(JSON.parse(mineRow?.data ?? '{}')) ?? {}; } catch { mine = {}; }
    const next = mergeProgress(mine, from);
    merged = Object.keys(from).length;
    await db.prepare('INSERT INTO player_progress (player, data, updated) VALUES (?, ?, ?) ON CONFLICT(player) DO UPDATE SET data = excluded.data, updated = excluded.updated').bind(target, JSON.stringify(next), now).run();
    await db.prepare('DELETE FROM player_progress WHERE player = ?').bind(oldId).run();
  }
  // Visit days and earned frames move too, so a streak does not restart and a badge does not vanish.
  await db.prepare('INSERT OR IGNORE INTO visit_days (player_id, day) SELECT ?, day FROM visit_days WHERE player_id = ?').bind(target, oldId).run().catch(() => undefined);
  await db.prepare('DELETE FROM visit_days WHERE player_id = ?').bind(oldId).run().catch(() => undefined);
  await db.prepare('INSERT OR IGNORE INTO earned_frames (player_id, frame, at) SELECT ?, frame, at FROM earned_frames WHERE player_id = ?').bind(target, oldId).run().catch(() => undefined);
  await db.prepare('DELETE FROM earned_frames WHERE player_id = ?').bind(oldId).run().catch(() => undefined);
  return { adopted: true, merged };
}
