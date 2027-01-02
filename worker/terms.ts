import type { D1Database } from './types';
import { requireSession } from './session';

// The terms a student agrees to before signing in. The version is the contract: bump it whenever the meaning of
// the page changes, and every account is asked again on its next sign-in. The page prints the version it shows,
// and the agreement is written against the account with the moment it was given, so it can be proved later.
export const TERMS_VERSION = '2027-01-02.2';
export const TERMS_UPDATED = '2027-01-02';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
function ensureTermsSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS terms_consents (player TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, door TEXT, PRIMARY KEY (player, version))').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS terms_consents_at ON terms_consents (at)').run().catch(() => undefined);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// Only the version the site is actually showing counts. An older or made-up version is not consent to this one.
export const termsAgreed = (version: unknown): boolean => typeof version === 'string' && version === TERMS_VERSION;

// The app door had a grace window. Builds already installed when the gate shipped send no terms at all, so from
// the day it went in until the end of 5 January 2027 an app sign-in without the current version is let through
// and written down as pending, never as consent. From 6 January it refuses like the web door. The web door has
// no window at all: a browser always has the new page in front of it.
export const TERMS_GRACE_UNTIL = Date.parse('2027-01-05T23:59:59+02:00');
export const inTermsGrace = (now: number, door: string): boolean => door === 'android' && now <= TERMS_GRACE_UNTIL;

// An app sign-in let through by the grace window. It is not consent and it is never counted as consent: it is a
// row that says this account still owes an answer, so it can be asked once its build is updated.
export async function recordPendingConsent(db: D1Database, player: string, version: unknown, now: number, door: string): Promise<void> {
  try {
    await ensureTermsSchema(db);
    await db.prepare('CREATE TABLE IF NOT EXISTS terms_pending (player TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, door TEXT, PRIMARY KEY (player, version))').run();
    const shown = typeof version === 'string' && version ? version : 'none';
    await db.prepare('INSERT OR REPLACE INTO terms_pending (player, version, at, door) VALUES (?, ?, ?, ?)').bind(player, shown, now, door).run();
  } catch (e) {
    console.error('terms_pending_write', e instanceof Error ? e.message : 'unknown');
  }
}

// Writes the agreement against the account. A failure is logged, never turned into a cheerful answer: an
// agreement that looks recorded and is not is worse than no agreement at all.
export async function recordConsent(db: D1Database, player: string, version: unknown, now: number, door: string | null = null): Promise<boolean> {
  if (!termsAgreed(version) || !player) return false;
  try {
    await ensureTermsSchema(db);
    await db.prepare('INSERT OR IGNORE INTO terms_consents (player, version, at, door) VALUES (?, ?, ?, ?)').bind(player, TERMS_VERSION, now, door).run();
    return true;
  } catch (e) {
    console.error('terms_consent_write', e instanceof Error ? e.message : 'unknown');
    return false;
  }
}

// A change is announced before it takes effect. The notice lives in kv (terms_notice = {"version":"…","date":"…"}) and
// the site shows it to everybody, signed in or not; the change itself is the version bump, which asks again. A read
// that fails says so in the log and shows no notice rather than a made-up one.
async function termsNotice(db: D1Database): Promise<{ version: string; date: string | null } | null> {
  try {
    const row = await db.prepare("SELECT v FROM kv WHERE k = 'terms_notice'").first<{ v: string }>();
    if (!row?.v) return null;
    const parsed = JSON.parse(row.v) as { version?: unknown; date?: unknown };
    if (typeof parsed.version !== 'string' || !parsed.version) return null;
    return { version: parsed.version, date: typeof parsed.date === 'string' ? parsed.date : null };
  } catch (e) {
    console.error('terms_notice_read', e instanceof Error ? e.message : 'unknown');
    return null;
  }
}

export async function handleTerms(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  if (url.pathname === '/api/terms' && request.method === 'GET') return json({ version: TERMS_VERSION, updated: TERMS_UPDATED, notice: await termsNotice(db) });
  if (url.pathname === '/api/terms/consent' && request.method === 'GET') {
    const auth = await requireSession(request, db, '', now);
    if ('response' in auth) return auth.response;
    try {
      await ensureTermsSchema(db);
      const row = await db.prepare('SELECT version, at FROM terms_consents WHERE player = ? ORDER BY at DESC LIMIT 1').bind(auth.player).first<{ version: string; at: number }>();
      // `blocking` is a server switch, not a build decision: the app reads it to know whether a changed-terms notice
      // only reminds or holds the screen. It is false for now, so a stale build cannot freeze the answer into itself.
      return json({ version: TERMS_VERSION, agreed: row?.version === TERMS_VERSION, at: row?.at ?? null, blocking: false });
    } catch (e) {
      console.error('terms_consent_read', e instanceof Error ? e.message : 'unknown');
      return json({ error: 'not_read', version: TERMS_VERSION }, 500);
    }
  }
  if (url.pathname === '/api/terms/consent' && request.method === 'POST') {
    const auth = await requireSession(request, db, '', now);
    if ('response' in auth) return auth.response;
    const body = await request.json().catch(() => null) as { version?: unknown } | null;
    if (!termsAgreed(body?.version)) return json({ error: 'terms_stale', version: TERMS_VERSION }, 400);
    const saved = await recordConsent(db, auth.player, body?.version, now, 'web');
    if (!saved) return json({ error: 'not_saved', version: TERMS_VERSION }, 500);
    return json({ ok: true, version: TERMS_VERSION, at: now });
  }
  return json({ error: 'not_found' }, 404);
}
