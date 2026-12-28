import type { D1Database } from './types';

// A signed-in student is a row in `sessions`, and the browser holds only a random token in an
// httpOnly cookie. The player id stops being a credential: a request that carries no valid session
// cannot write anything, and a request that names a different player than its session is refused.
export const SESSION_COOKIE = 'mj_session';
const SESSION_DAYS = 180;
const TOKEN_RE = /^[0-9a-f]{64}$/;
export const PLAYER_RE = /^[0-9a-f-]{36}$/;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
export function ensureSessionSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // One cheap read first: the index only exists if the table was set up, so this answers "already done"
    // in one round trip instead of two. If the probe cannot answer, the full setup runs exactly as before.
    const has = await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND name = 'sessions_player'").first<{ n: number }>().catch(() => null);
    if (has && has.n > 0) return;
    await db.prepare('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player)').run().catch(() => undefined);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

function cookieValue(request: Request): string {
  const header = request.headers.get('cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return rest.join('=');
  }
  return '';
}

const randomToken = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
};

// Issues a session for a player and returns the Set-Cookie value that carries it.
export async function startSession(db: D1Database, player: string, now = Date.now()): Promise<{ token: string; cookie: string }> {
  await ensureSessionSchema(db);
  const token = randomToken();
  const expires = now + SESSION_DAYS * 86400_000;
  await db.prepare('INSERT INTO sessions (token, player, created, expires) VALUES (?, ?, ?, ?)').bind(token, player, now, expires).run();
  // One live session per player per browser generation is enough: old ones expire on their own.
  await db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now).run().catch(() => undefined);
  return { token, cookie: `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}` };
}

export const clearCookie = `${SESSION_COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

export async function sessionPlayer(request: Request, db: D1Database, now = Date.now()): Promise<string | null> {
  const token = cookieValue(request);
  if (!TOKEN_RE.test(token)) return null;
  await ensureSessionSchema(db);
  const row = await db.prepare('SELECT player, expires FROM sessions WHERE token = ?').bind(token).first<{ player: string; expires: number }>();
  if (!row) return null;
  if (row.expires < now) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run().catch(() => undefined);
    return null;
  }
  return row.player;
}

export async function endSession(request: Request, db: D1Database): Promise<void> {
  const token = cookieValue(request);
  if (!TOKEN_RE.test(token)) return;
  await ensureSessionSchema(db);
  await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run().catch(() => undefined);
}

export type Auth = { player: string } | { response: Response };
const noSession = () => json({ error: 'no_session' }, 401);

// Every write calls this first. `claimed` is whatever player id the body or query string named: when
// it is present and belongs to somebody else, the answer is 403 and nothing is written.
export async function requireSession(request: Request, db: D1Database, claimed?: unknown, now = Date.now()): Promise<Auth> {
  const player = await sessionPlayer(request, db, now);
  if (!player) return { response: noSession() };
  if (typeof claimed === 'string' && claimed && claimed !== player) return { response: json({ error: 'forbidden' }, 403) };
  return { player };
}

export function withCookie(response: Response, cookie: string): Response {
  const out = new Response(response.body, response);
  out.headers.append('set-cookie', cookie);
  return out;
}
