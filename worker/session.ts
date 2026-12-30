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
    // One cheap read first, asking for the column this setup adds as well as the table: a probe that only
    // checks for the table reports "already done" on a database built before the column existed, and the
    // column then never gets added - which is what happened with last_seen.
    const has = await db.prepare("SELECT (SELECT COUNT(*) FROM pragma_table_info('sessions') WHERE name = 'last_seen') AS col, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = 'sessions_player') AS idx").first<{ col: number; idx: number }>().catch(() => null);
    if (has && has.col > 0 && has.idx > 0) return;
    await db.prepare('CREATE TABLE IF NOT EXISTS sessions (token TEXT PRIMARY KEY, player TEXT NOT NULL, created INTEGER NOT NULL, expires INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player)').run().catch(() => undefined);
    // When the session was last used, so its length is measured from two real instants instead of guessed.
    await db.prepare('ALTER TABLE sessions ADD COLUMN last_seen INTEGER').run().then(() => undefined, (e) => console.error('session_schema_last_seen', e instanceof Error ? e.message : 'unknown'));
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

// The app holds the token itself: POST /api/app/redeem returns it in its JSON body, and every sign-in
// response carries it in the x-session-token header, because a native HTTP client keeps no cookie jar.
// It is the same credential the cookie carries, so it is accepted from an explicit header too. Neither
// header can be set by a cross-site form or image, so this adds no CSRF surface to the cookie path.
function headerValue(request: Request): string {
  const bearer = /^Bearer\s+([0-9a-f]{64})$/i.exec((request.headers.get('authorization') ?? '').trim());
  if (bearer) return bearer[1];
  const direct = (request.headers.get('x-session-token') ?? '').trim();
  return TOKEN_RE.test(direct) ? direct : '';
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
  const token = cookieValue(request) || headerValue(request);
  if (!TOKEN_RE.test(token)) return null;
  await ensureSessionSchema(db);
  const row = await db.prepare('SELECT player, expires, last_seen FROM sessions WHERE token = ?').bind(token).first<{ player: string; expires: number; last_seen: number | null }>();
  if (!row) return null;
  // Touch at most once a minute: a session's length is its last activity minus its start, and one write a
  // minute per session is the smallest that makes that true without a write on every request.
  if (!row.last_seen || now - row.last_seen > 60_000) {
    await db.prepare('UPDATE sessions SET last_seen = ? WHERE token = ?').bind(now, token).run().catch(() => undefined);
  }
  if (row.expires < now) {
    await db.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run().catch(() => undefined);
    return null;
  }
  return row.player;
}

export async function endSession(request: Request, db: D1Database): Promise<void> {
  const token = cookieValue(request) || headerValue(request);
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

export function withCookie(response: Response, cookie: string, token?: string): Response {
  const out = new Response(response.body, response);
  out.headers.append('set-cookie', cookie);
  // The same session, in a form a client without a cookie jar can keep and send back.
  if (token) out.headers.set('x-session-token', token);
  return out;
}
