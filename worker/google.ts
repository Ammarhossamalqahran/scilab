import type { D1Database } from './types';
import { termsAgreed, recordConsent, recordPendingConsent, inTermsGrace, TERMS_VERSION } from './terms';
import { startSession, withCookie, requireSession, endSession, clearCookie } from './session';
import { adoptOldPlayer } from './adopt';
import { ensureSchema, ipHash } from './leaderboard';
import { hashCode } from './hash';
import { ownerSessionFor } from './adminAuth';
import { recordSignIn } from './sources';
import { staffRole } from './names';
import { attachByInvite } from './uni';

// Optional "Link your Google account". Sign-in uses Google Identity Services in the browser; here the
// returned ID token is verified (Google's public signing keys, our Client ID as audience). Only a salted
// hash of Google's stable user id ("sub") is stored: no email, no name, no picture.
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { at: number; keys: Jwk[] } | null = null;
async function googleKeys(fetchImpl: typeof fetch, now: number): Promise<Jwk[]> {
  if (jwksCache && now - jwksCache.at < 3600_000) return jwksCache.keys;
  const res = await fetchImpl(JWKS_URL);
  if (!res.ok) throw new Error('jwks');
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache = { at: now, keys };
  return keys;
}
const b64uBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

// Returns Google's user id ("sub") when the token is genuine, for this app, and not expired. Otherwise null.
export type IdClaims = { sub: string; email?: string; email_verified?: boolean | string; given_name?: string; name?: string };
export async function verifyIdToken(token: unknown, clientId: string, now = Date.now(), fetchImpl: typeof fetch = fetch, nonce?: string): Promise<string | null> {
  return (await verifyIdClaims(token, clientId, now, fetchImpl, nonce))?.sub ?? null;
}
// Same checks, but returns the verified claims (the admin sign-in needs the email).
export async function verifyIdClaims(token: unknown, clientId: string, now = Date.now(), fetchImpl: typeof fetch = fetch, nonce?: string): Promise<IdClaims | null> {
  return (await verifyIdClaimsWhy(token, clientId, now, fetchImpl, nonce)).claims;
}
// Which check refused a token. Only ever written to D1 as a short code, so the next refused sign-in says why.
export type VerifyWhy = 'shape' | 'alg' | 'key' | 'sig' | 'iss' | 'aud' | 'nonce' | 'exp' | 'sub' | 'jwks' | 'ok';
export async function verifyIdClaimsWhy(token: unknown, clientId: string, now = Date.now(), fetchImpl: typeof fetch = fetch, nonce?: string): Promise<{ claims: IdClaims | null; why: VerifyWhy }> {
  const fail = (why: VerifyWhy) => ({ claims: null, why });
  if (typeof token !== 'string' || !clientId || token.length > 4000) return fail('shape');
  const parts = token.split('.');
  if (parts.length !== 3) return fail('shape');
  try {
    const header = JSON.parse(new TextDecoder().decode(b64uBytes(parts[0]))) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return fail('alg');
    let jwk: Jwk | undefined;
    try { jwk = (await googleKeys(fetchImpl, now)).find((k) => k.kid === header.kid); } catch { return fail('jwks'); }
    if (!jwk) return fail('key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uBytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return fail('sig');
    const c = JSON.parse(new TextDecoder().decode(b64uBytes(parts[1]))) as { iss?: string; aud?: string; exp?: number; sub?: string; nonce?: string; email?: string; email_verified?: boolean | string; given_name?: string; name?: string };
    if (c.iss !== 'accounts.google.com' && c.iss !== 'https://accounts.google.com') return fail('iss');
    if (c.aud !== clientId) return fail('aud');
    if (nonce !== undefined && c.nonce !== nonce) return fail('nonce'); // ties the token to the sign-in this browser started
    if (typeof c.exp !== 'number' || c.exp * 1000 < now) return fail('exp');
    if (typeof c.sub !== 'string' || c.sub.length === 0 || c.sub.length >= 64) return fail('sub');
    return { claims: { sub: c.sub, email: typeof c.email === 'string' ? c.email : undefined, email_verified: c.email_verified, given_name: typeof c.given_name === 'string' ? c.given_name : undefined, name: typeof c.name === 'string' ? c.name : undefined }, why: 'ok' };
  } catch { return fail('shape'); }
}

// One row per Google ID token that has signed somebody in through the app door. The token itself is never stored,
// only its hash. A resend inside the grace window is treated as the app retrying after a lost response.
const GOOGLE_REPLAY_GRACE_MS = 120_000;
let googleUsedReady: Promise<void> | null = null;
function ensureGoogleUsedSchema(db: D1Database): Promise<void> {
  googleUsedReady ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS google_used_tokens (hash TEXT PRIMARY KEY, sub TEXT NOT NULL, at INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS google_used_tokens_at ON google_used_tokens (at)').run().catch(() => undefined);
  })().catch((e) => { googleUsedReady = null; throw e; });
  return googleUsedReady;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function googleTokenSeen(db: D1Database, hash: string, now: number): Promise<'free' | 'retry' | 'replay'> {
  await ensureGoogleUsedSchema(db);
  const row = await db.prepare('SELECT at FROM google_used_tokens WHERE hash = ?').bind(hash).first<{ at: number }>();
  if (!row) return 'free';
  return now - row.at <= GOOGLE_REPLAY_GRACE_MS ? 'retry' : 'replay';
}

async function googleTokenRemember(db: D1Database, hash: string, sub: string, now: number): Promise<void> {
  await ensureGoogleUsedSchema(db);
  await db.prepare('INSERT OR REPLACE INTO google_used_tokens (hash, sub, at) VALUES (?, ?, ?)').bind(hash, sub, now).run();
}

async function ensureGoogleSchema(db: D1Database): Promise<void> {
  await ensureSchema(db);
  await db.prepare('ALTER TABLE players ADD COLUMN google_hash TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS players_google ON players (google_hash) WHERE google_hash IS NOT NULL').run().then(() => undefined, () => undefined);
  // Who the account belongs to: the verified email and display name from the provider, and which provider
  // it came from. Google is the only one wired so far; the columns exist now so Microsoft can use the same
  // row shape without another migration later.
  await db.prepare('ALTER TABLE players ADD COLUMN email TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('ALTER TABLE players ADD COLUMN name TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('ALTER TABLE players ADD COLUMN provider TEXT').run().then(() => undefined, () => undefined);
  await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
}
const PLAYER_RE = /^[0-9a-f-]{36}$/;

export async function handleGoogle(request: Request, db: D1Database, url: URL, clientId: string | undefined, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<Response> {
  if (url.pathname === '/api/google/config' && request.method === 'GET') return json({ clientId: clientId || '' });
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (!clientId) return json({ error: 'not_configured' }, 503);
  await ensureGoogleSchema(db);
  const ip = await ipHash(request);
  const n = await db.prepare("SELECT COUNT(*) AS n FROM code_rl WHERE kind = 'google' AND ip = ? AND at > ?").bind(ip, now - 600_000).first<{ n: number }>();
  if ((n?.n ?? 0) >= 30) return json({ error: 'rate_limited' }, 429);
  await db.prepare("INSERT INTO code_rl (kind, ip, at) VALUES ('google', ?, ?)").bind(ip, now).run();
  const body = await request.json().catch(() => null) as { player?: unknown; credential?: unknown; idToken?: unknown; nonce?: unknown; create?: unknown; adopt?: unknown; terms?: unknown; door?: unknown } | null;
  // Nobody signs in or links an account without agreeing to the terms first. The agreement is written against
  // the account the moment it is created or found, so it is provable rather than implied by a checkbox.
  const terms = typeof body?.terms === 'string' ? body.terms : '';
  // The door: the app marks every request X-Client: android and may also say door "app". It gets the same grace
  // window the Microsoft door has, because an installed build cannot be updated in the minute a version moves.
  const appDoor = (request.headers.get('x-client') ?? '').trim().toLowerCase() === 'android' || (typeof body?.door === 'string' && /^(app|android)$/i.test(body.door.trim()));
  if (!termsAgreed(terms) && !inTermsGrace(now, appDoor ? 'android' : 'web') && (url.pathname === '/api/google/signin' || url.pathname === '/api/google/link')) return json({ error: 'terms_required', version: TERMS_VERSION }, 400);
  const player = typeof body?.player === 'string' && PLAYER_RE.test(body.player) ? body.player : '';
  const nonce = typeof body?.nonce === 'string' && /^[0-9a-f]{32}$/.test(body.nonce) ? body.nonce : null;
  // The token itself: the web calls it `credential` (the Google Identity Services name), a native client built against
  // the Microsoft contract naturally calls it `idToken`. Both are read here and both are verified the same way - the
  // name is not the security boundary, the signature, issuer, audience and expiry are.
  const credential = typeof body?.credential === 'string' ? body.credential : typeof body?.idToken === 'string' ? body.idToken : body?.credential;
  const hashSub = async (sub: string) => hashCode(db, `google:${sub}`);
  // The verified identity the provider gave us, written onto the row. The email is lowercased and kept so
  // the owner can see whose account a player is; the name is the provider's own spelling.
  const saveIdentity = async (id: string, c: { email?: string; name?: string; given_name?: string }, provider: string) => {
    const email = typeof c.email === 'string' && c.email.includes('@') ? c.email.trim().toLowerCase().slice(0, 160) : null;
    const name = (c.name || c.given_name || '').trim().slice(0, 80) || null;
    await db.prepare('UPDATE players SET email = ?, name = ?, provider = ? WHERE id = ?').bind(email, name, provider, id).run().catch(() => undefined);
    // A university-domain email joins its university here, where the account is written.
    if (email) await attachByInvite(db, id, email, now).catch(() => undefined);
  };
  // Why the last sign-in was refused, readable in D1. A code and a timestamp only: no token, no identity.
  const noteFailure = async (code: string) => {
    // Field names, never values: enough to see that a token arrived under a name nobody read, without keeping a token.
    const fields = body && typeof body === 'object' ? Object.keys(body).sort().join('+').slice(0, 80) : 'none';
    const door = appDoor ? 'app' : 'web';
    await db.prepare("INSERT INTO kv (k, v) VALUES ('google_last', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(`${url.pathname} ${code} ${door} ${fields} ${now}`).run().catch(() => undefined);
  };

  // Link this player (name) to a Google account.
  if (url.pathname === '/api/google/link') {
    if (!player) return json({ error: 'bad_request' }, 400);
    const linked = nonce ? await verifyIdClaims(credential, clientId, now, fetchImpl, nonce) : null;
    const sub = linked?.sub ?? null;
    if (!sub) return json({ error: 'bad_token' }, 401);
    const me = await db.prepare('SELECT id FROM players WHERE id = ?').bind(player).first();
    if (!me) return json({ error: 'no_profile' }, 404);
    const h = await hashSub(sub);
    const other = await db.prepare('SELECT id FROM players WHERE google_hash = ? AND id != ?').bind(h, player).first();
    if (other) return json({ error: 'already_linked' }, 409);
    await db.prepare('UPDATE players SET google_hash = ? WHERE id = ?').bind(h, player).run();
    if (linked) await saveIdentity(player, linked, 'google');
    const session = await startSession(db, player, now);
    await recordSignIn(db, player, 'web', now, 0, 'google');
    if (termsAgreed(terms)) await recordConsent(db, player, terms, now, 'web'); else await recordPendingConsent(db, player, terms, now, appDoor ? 'android' : 'web');
    const role = await staffRole(db, player);
    return withCookie(json({ ok: true, admin: await ownerSessionFor(db, sub, now), role, staff: role !== 'student' }), session.cookie, session.token);
  }
  // Sign in on a new device: find the player linked to this Google account.
  if (url.pathname === '/api/google/signin') {
    // A native app signs in through Google Play services and never sees the browser's nonce, so the app door is
    // accepted on the token itself - signature, issuer, audience, expiry - and what replaces the nonce is single
    // use: the token's hash is written the first time it signs anybody in, and the same token cannot sign anybody
    // in again after a short resend grace. The web door keeps requiring its nonce exactly as before.
    const appToken = appDoor && !nonce;
    let checked: { claims: IdClaims | null; why: VerifyWhy };
    if (nonce) checked = await verifyIdClaimsWhy(credential, clientId, now, fetchImpl, nonce);
    else if (appToken) checked = await verifyIdClaimsWhy(credential, clientId, now, fetchImpl);
    else checked = { claims: null, why: 'nonce' as const };
    const claims = checked.claims;
    if (!claims) { await noteFailure(nonce ? checked.why : appToken ? checked.why : 'nonce'); return json({ error: 'bad_token', why: checked.why }, 401); }
    if (appToken) {
      const tokenHash = await sha256Hex(typeof credential === 'string' ? credential : '');
      const seen = await googleTokenSeen(db, tokenHash, now).catch(() => 'free' as const);
      if (seen === 'replay') { await noteFailure('replay'); return json({ error: 'bad_token', why: 'replay' }, 401); }
      await googleTokenRemember(db, tokenHash, claims.sub, now).catch(() => undefined);
    }
    const sub = claims.sub;
    const row = await db.prepare('SELECT id, nick, avatar, frame FROM players WHERE google_hash = ?').bind(await hashSub(sub)).first<{ id: string; nick: string; avatar: string | null; frame: string | null }>();
    const admin = await ownerSessionFor(db, sub, now);
    if (!row && body?.create === true) {
      // New visitor who chose "Sign in with Google" on the welcome screen: make a profile named after the first name
      // on the Google account. Only that display name becomes the leaderboard name (editable later). No email, no picture.
      const base = (claims.given_name || claims.name || '').normalize('NFC').replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 12).trim();
      const stem = /^[\p{L}\p{N}]/u.test(base) && base.length >= 2 ? base : 'Student';
      const id = crypto.randomUUID();
      for (let i = 0; i < 8; i++) {
        const nick = i === 0 ? stem : `${stem}${Math.floor(10 + Math.random() * 990)}`;
        try {
          await db.prepare('INSERT INTO players (id, nick, nick_lc, created, google_hash) VALUES (?, ?, ?, ?, ?)').bind(id, nick, nick.toLowerCase(), now, await hashSub(sub)).run();
          await saveIdentity(id, claims, 'google');
          await adoptOldPlayer(db, id, body?.adopt, now).catch(() => undefined);
          const session = await startSession(db, id, now);
          await recordSignIn(db, id, 'web', now, 0, 'google');
          if (termsAgreed(terms)) await recordConsent(db, id, terms, now, 'web'); else await recordPendingConsent(db, id, terms, now, appDoor ? 'android' : 'web');
          const role = await staffRole(db, id);
          return withCookie(json({ player: id, nick, avatar: null, admin, role, staff: role !== 'student', created: true }), session.cookie, session.token);
        } catch { const again = await db.prepare('SELECT id, nick, avatar FROM players WHERE google_hash = ?').bind(await hashSub(sub)).first<{ id: string; nick: string; avatar: string | null }>(); if (again) { const session = await startSession(db, again.id, now); await recordSignIn(db, again.id, 'web', now, 0, 'google'); const role = await staffRole(db, again.id); return withCookie(json({ player: again.id, nick: again.nick, avatar: again.avatar, admin, role, staff: role !== 'student' }), session.cookie, session.token); } }
      }
      return json({ error: 'nick_taken', admin }, 409);
    }
    if (!row) { await noteFailure('no_account'); return json({ error: 'no_account', admin }, 404); }
    await saveIdentity(row.id, claims, 'google');
    await adoptOldPlayer(db, row.id, body?.adopt, now).catch(() => undefined);
    const session = await startSession(db, row.id, now);
    await recordSignIn(db, row.id, 'web', now, 0, 'google');
    if (termsAgreed(terms)) await recordConsent(db, row.id, terms, now, 'web'); else await recordPendingConsent(db, row.id, terms, now, appDoor ? 'android' : 'web');
    const role = await staffRole(db, row.id);
    return withCookie(json({ player: row.id, nick: row.nick, avatar: row.avatar, frame: row.frame, admin, role, staff: role !== 'student' }), session.cookie, session.token);
  }
  if (url.pathname === '/api/google/status') {
    const auth = await requireSession(request, db, player, now);
    if ('response' in auth) return auth.response;
    const row = await db.prepare('SELECT google_hash, owner, frame, email, provider FROM players WHERE id = ?').bind(auth.player).first<{ google_hash: string | null; owner: number | null; frame: string | null; email: string | null; provider: string | null }>();
    // `owner` is already public (leaderboard mark). It only tells the app whether to try a silent owner re-check; it grants nothing.
    const role = await staffRole(db, auth.player);
    return json({ linked: !!row?.google_hash, owner: row?.owner === 1, role, staff: role !== 'student', frame: row?.frame ?? null, email: row?.email ?? null, provider: row?.provider ?? 'google' });
  }
  if (url.pathname === '/api/google/unlink') {
    const auth = await requireSession(request, db, player, now);
    if ('response' in auth) return auth.response;
    await db.prepare('UPDATE players SET google_hash = NULL WHERE id = ?').bind(auth.player).run();
    await endSession(request, db);
    const out = json({ ok: true });
    out.headers.append('set-cookie', clearCookie);
    return out;
  }
  return json({ error: 'not_found' }, 404);
}
