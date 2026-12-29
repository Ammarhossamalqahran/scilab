import type { D1Database } from './types';
import { canWear, SERVER_FRAMES, OWNER_ONLY } from './frames';
import { ensureSchema, ipHash } from './leaderboard';
import { requireSession } from './session';
import { isStaff, nickBlocked, screenNick, staffRole } from './names';

// POST /api/profile {player, nick?, avatar?}: change the name and/or avatar of an existing player.
// Same trust level as posting a score: whoever holds the player id (kept in the browser) can edit it.
const NICK_RE = /^[\p{L}\p{N}][\p{L}\p{N} _\-.]{1,15}$/u;
const FRAME_IDS = ['gold', ...SERVER_FRAMES, ...OWNER_ONLY];
export const AVATAR_RE = /^[a-z0-9-]{1,20}$/;
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleProfile(request: Request, db: D1Database, now = Date.now()): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  await ensureSchema(db);
  await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  const ip = await ipHash(request);
  const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'profile' AND ip = ? AND at > ?").bind(ip, now - 3600_000).first<{ n: number }>();
  if ((n?.n ?? 0) >= 60) return json({ error: 'rate_limited' }, 429);
  await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('profile', ?, ?)").bind(ip, now).run();
  const body = await request.json().catch(() => null) as { player?: unknown; nick?: unknown; avatar?: unknown; frame?: unknown } | null;
  const claimed = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';
  const auth = await requireSession(request, db, claimed, now);
  if ('response' in auth) return auth.response;
  const player = auth.player;
  const row = await db.prepare('SELECT nick, owner FROM players WHERE id = ?').bind(player).first<{ nick: string; owner: number | null }>();
  if (!row) return json({ error: 'no_profile' }, 404);
  if (typeof body?.avatar === 'string') {
    if (!AVATAR_RE.test(body.avatar)) return json({ error: 'bad_avatar' }, 400);
    await db.prepare('UPDATE players SET avatar = ? WHERE id = ?').bind(body.avatar, player).run();
  }
  if (typeof body?.frame === 'string') {
    if (!FRAME_IDS.includes(body.frame)) return json({ error: 'bad_frame' }, 400);
    if (!(await canWear(db, player, row.owner, body.frame))) return json({ error: 'frame_locked' }, 403);
    await db.prepare('UPDATE players SET frame = ? WHERE id = ?').bind(body.frame, player).run();
  }
  let nick = row.nick;
  if (typeof body?.nick === 'string') {
    const clean = body.nick.trim().replace(/\s+/g, ' ');
    if (!NICK_RE.test(clean)) return json({ error: 'bad_nick' }, 400);
    // The owner keeps his own name; everyone else is refused a name that pretends to be the administration,
    // and nobody may store an obscene one. The stored name is never rewritten, only accepted or refused.
    const verdict = screenNick(clean);
    if (verdict && !(verdict.code === 'nick_impersonation' && (await isStaff(db, player)))) {
      return json({ error: verdict.code, messageAr: verdict.messageAr }, 400);
    }
    if (clean !== row.nick) {
      if (await nickBlocked(db, player, clean.toLowerCase())) return json({ error: 'nick_reserved' }, 409);
      const taken = await db.prepare('SELECT id FROM players WHERE nick_lc = ? AND id != ?').bind(clean.toLowerCase(), player).first();
      if (taken) return json({ error: 'nick_taken' }, 409);
      try { await db.prepare('UPDATE players SET nick = ?, nick_lc = ? WHERE id = ?').bind(clean, clean.toLowerCase(), player).run(); } catch { return json({ error: 'nick_taken' }, 409); }
      nick = clean;
    }
  }
  // The rank travels with the profile answer so a client never has to infer it from the name.
  const role = await staffRole(db, player);
  return json({ ok: true, nick, role, staff: role !== 'student' });
}
