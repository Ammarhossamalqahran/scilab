import type { D1Database } from './types';
import { requireSession } from './session';

// Threads: one conversation per player, many messages, both directions, nothing destroyed.
//
// The thread belongs to the player id, exactly like the inbox it extends: whoever holds that id in a
// browser can read it. It is not a verified identity, and this file does not pretend otherwise.
export const THREAD_MAX = 1000;
const STUDENT_PER_HOUR = 20;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
export function ensureThreadSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS thread_msgs (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, from_role TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, read_at INTEGER, by TEXT)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS thread_msgs_player ON thread_msgs (player_id, created)').run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

export type ThreadMessage = { id: string; from: 'staff' | 'student'; body: string; at: number; readAt: number | null };

export function cleanBody(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const body = raw.trim();
  return body.length >= 1 && body.length <= THREAD_MAX ? body : null;
}

// Appends one message and returns it. Used by the staff reply route and by the winner message, so a
// message the owner sends from the old panel shows up in the same thread the app reads.
export async function appendThread(db: D1Database, player: string, from: 'staff' | 'student', body: string, now: number, by: string | null): Promise<ThreadMessage> {
  await ensureThreadSchema(db);
  const id = crypto.randomUUID();
  await db.prepare('INSERT INTO thread_msgs (id, player_id, from_role, body, created, read_at, by) VALUES (?, ?, ?, ?, ?, NULL, ?)').bind(id, player, from, body, now, by).run();
  return { id, from, body, at: now, readAt: null };
}

async function rateLimited(db: D1Database, key: string, limit: number, windowMs: number, now: number): Promise<boolean> {
  await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'thread_student' AND ip = ? AND at > ?").bind(key, now - windowMs).first<{ n: number }>();
  if ((n?.n ?? 0) >= limit) return true;
  await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('thread_student', ?, ?)").bind(key, now).run();
  return false;
}

// The student's own thread. The player always comes from the session, never from the body.
export async function handleThreads(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  if (url.pathname !== '/api/thread/mine') return json({ error: 'not_found' }, 404);
  await ensureThreadSchema(db);
  const auth = await requireSession(request, db, url.searchParams.get('player') ?? '', now);
  if ('response' in auth) return auth.response;
  const player = auth.player;

  if (request.method === 'GET') {
    const rows = await db.prepare('SELECT id, from_role, body, created, read_at FROM thread_msgs WHERE player_id = ? ORDER BY created ASC LIMIT 200').bind(player).all<{ id: string; from_role: string; body: string; created: number; read_at: number | null }>();
    const messages: ThreadMessage[] = (rows.results ?? []).map((r) => ({ id: r.id, from: r.from_role === 'staff' ? 'staff' : 'student', body: r.body, at: r.created, readAt: r.read_at }));
    const unread = messages.filter((m) => m.from === 'staff' && m.readAt === null).length;
    // Reading the thread is what marks the staff's messages read: nothing is deleted, only the time it
    // was read is kept, and the staff side still sees that it was delivered.
    if (unread) await db.prepare("UPDATE thread_msgs SET read_at = ? WHERE player_id = ? AND from_role = 'staff' AND read_at IS NULL").bind(now, player).run().catch(() => undefined);
    return json({ messages, unread });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null) as { body?: unknown } | null;
    const text = cleanBody(body?.body);
    if (!text) return json({ error: 'bad_body' }, 400);
    if (await rateLimited(db, player, STUDENT_PER_HOUR, 3600_000, now)) return json({ error: 'rate_limited' }, 429);
    const message = await appendThread(db, player, 'student', text, now, null);
    return json({ ok: true, message });
  }
  return json({ error: 'method_not_allowed' }, 405);
}
