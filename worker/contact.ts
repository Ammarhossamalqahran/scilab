import type { D1Database } from './types';
import { ipHash } from './leaderboard';
import { authorize } from './admin';
import { turnstileOk } from './turnstile';

// The contact form on his own server: no third-party key, no email provider, the message stays in D1.
// Protected the same way as the rest of the admin surface (owner key or owner session), and the public
// side is rate-limited per address with a honeypot, so a script cannot fill the table.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const MAX_NAME = 80;
const MAX_EMAIL = 160;
const MAX_MESSAGE = 2000;
const PER_HOUR = 5;
const KEEP_DAYS = 365;

let contactReady: Promise<void> | null = null;
export async function ensureContactSchema(db: D1Database): Promise<void> {
  // Two DDL statements ran on every contact request, cached or not. One probe answers "already set up"
  // instead; if it cannot answer, the full setup runs exactly as before.
  contactReady ??= (async () => {
    const has = await db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE type = 'index' AND name = 'contact_at'").first<{ n: number }>().catch(() => null);
    if (has && has.n > 0) return;
    await db.prepare("CREATE TABLE IF NOT EXISTS contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, name TEXT NOT NULL, email TEXT, message TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'new', ip TEXT)").run();
    await db.prepare('CREATE INDEX IF NOT EXISTS contact_at ON contact_messages (at)').run();
  })().catch((e) => { contactReady = null; throw e; });
  return contactReady;
}

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const EMAIL_RE = /^[^@\s]+@[^@\s.]+\.[^@\s]+$/;

export async function handleContact(request: Request, db: D1Database, url: URL, now = Date.now(), turnstileSecret?: string): Promise<Response> {
  await ensureContactSchema(db);

  // POST /api/contact {name, email?, message, website?} - website is the honeypot and stays empty.
  if (url.pathname === '/api/contact' && request.method === 'POST') {
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return json({ error: 'bad_request' }, 400);
    // A bot fills the hidden field. It gets the same answer as a person, and nothing is stored.
    if (typeof body.website === 'string' && body.website.trim() !== '') return json({ ok: true });
    if (!(await turnstileOk(turnstileSecret, body.turnstileToken, request.headers.get('cf-connecting-ip')))) return json({ error: 'turnstile' }, 403);

    const name = clean(body.name, MAX_NAME);
    const email = clean(body.email, MAX_EMAIL).toLowerCase();
    const message = typeof body.message === 'string' ? body.message.trim().slice(0, MAX_MESSAGE) : '';
    if (name.length < 2) return json({ error: 'bad_name' }, 400);
    if (email && !EMAIL_RE.test(email)) return json({ error: 'bad_email' }, 400);
    if (message.length < 5) return json({ error: 'bad_message' }, 400);

    const ip = await ipHash(request);
    await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
    const hits = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'contact' AND ip = ? AND at > ?").bind(ip, now - 3600_000).first<{ n: number }>();
    if ((hits?.n ?? 0) >= PER_HOUR) return json({ error: 'rate_limited' }, 429);
    await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('contact', ?, ?)").bind(ip, now).run();
    await db.prepare("DELETE FROM code_rl WHERE kind = 'contact' AND at < ?").bind(now - 86400_000).run().catch(() => undefined);

    await db.prepare('INSERT INTO contact_messages (at, name, email, message, status, ip) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(now, name, email || null, message, 'new', ip).run();
    await db.prepare('DELETE FROM contact_messages WHERE at < ?').bind(now - KEEP_DAYS * 86400_000).run().catch(() => undefined);
    return json({ ok: true });
  }

  // GET /api/admin/messages - owner only, newest first.
  if (url.pathname === '/api/admin/messages' && request.method === 'GET') {
    const denied = await authorize(request, db, (request as Request & { adminKey?: string }).adminKey, now);
    if (denied) return denied;
    const rows = await db.prepare('SELECT id, at, name, email, message, status FROM contact_messages ORDER BY at DESC LIMIT 200').all<{ id: number; at: number; name: string; email: string | null; message: string; status: string }>();
    const unread = await db.prepare("SELECT COUNT(*) AS n FROM contact_messages WHERE status = 'new'").first<{ n: number }>();
    return json({ messages: rows.results, unread: unread?.n ?? 0 });
  }

  // POST /api/admin/message {id, action: 'read' | 'delete'} - owner only.
  if (url.pathname === '/api/admin/message' && request.method === 'POST') {
    const denied = await authorize(request, db, (request as Request & { adminKey?: string }).adminKey, now);
    if (denied) return denied;
    const body = (await request.json().catch(() => null)) as { id?: unknown; action?: unknown } | null;
    // Deleting a message stays key-only: a staff session may mark read, never delete.
    if (body?.action === 'delete' && request.headers.get('x-session-token')) return json({ error: 'destructive_not_allowed' }, 403);
    const id = Number(body?.id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'bad_id' }, 400);
    if (body?.action === 'delete') {
      await db.prepare('DELETE FROM contact_messages WHERE id = ?').bind(id).run();
      return json({ ok: true, deleted: id });
    }
    await db.prepare("UPDATE contact_messages SET status = 'read' WHERE id = ?").bind(id).run();
    return json({ ok: true, read: id });
  }

  return json({ error: 'not_found' }, 404);
}
