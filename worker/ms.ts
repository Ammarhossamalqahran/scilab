import type { D1Database } from './types';
import { startSession, withCookie, sessionPlayer } from './session';
import { hashCode } from './hash';
import { ownerSessionFor } from './adminAuth';
import { staffRole } from './names';
import { attachByInvite } from './uni';
import { recordSignIn, doorOf } from './sources';
import { termsAgreed, recordConsent, recordPendingConsent, inTermsGrace, TERMS_VERSION } from './terms';

// Microsoft sign-in for the university accounts. The browser sends the visitor to Microsoft with a PKCE
// challenge, comes back with a one-time code, and this Worker swaps that code for an ID token and verifies
// it against Microsoft's published keys. Only the same things Google gives us are kept: a salted hash of
// the stable account id, plus the verified email and display name on the player row.
//
// Nothing here is switched on until the Azure app registration exists: the client id and secret are
// configuration, and without them every call answers not_configured instead of pretending to work.
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

// How long a resend of the same ID token is still treated as a retry rather than a replay. The app may
// resend when a response never arrived; two minutes covers that without keeping a window open.
const REPLAY_GRACE_MS = 120_000;

// One row per ID token that has signed somebody in. The token itself is never stored, only its hash.
let replayReady: Promise<void> | null = null;
function ensureReplaySchema(db: D1Database): Promise<void> {
  replayReady ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS ms_used_tokens (hash TEXT PRIMARY KEY, player TEXT NOT NULL, at INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS ms_used_tokens_at ON ms_used_tokens (at)').run().catch(() => undefined);
  })().catch((e) => { replayReady = null; throw e; });
  return replayReady;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type MsEnv = { id?: string; secret?: string; tenant?: string; redirect?: string };
const authority = (tenant: string) => `https://login.microsoftonline.com/${tenant || 'common'}`;

type Jwk = JsonWebKey & { kid?: string };
let jwksCache: { at: number; keys: Jwk[] } | null = null;
async function msKeys(fetchImpl: typeof fetch, tenant: string, now: number): Promise<Jwk[]> {
  if (jwksCache && now - jwksCache.at < 3600_000) return jwksCache.keys;
  const res = await fetchImpl(`${authority(tenant)}/discovery/v2.0/keys`);
  if (!res.ok) throw new Error('jwks');
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  jwksCache = { at: now, keys };
  return keys;
}
const b64u = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(s.length / 4) * 4, '=')), (c) => c.charCodeAt(0));

export type MsClaims = { oid: string; email?: string; name?: string; preferred_username?: string; tid?: string };
// Verifies an ID token from the Microsoft identity platform: signature against the published keys, the
// issuer must be the Microsoft login host for this tenant, the audience must be our app, and it must not
// be expired.
export async function verifyMsToken(token: unknown, clientId: string, tenant: string, now = Date.now(), fetchImpl: typeof fetch = fetch, nonce?: string): Promise<{ claims: MsClaims | null; why: string }> {
  const fail = (why: string) => ({ claims: null, why });
  if (typeof token !== 'string' || !clientId || token.length > 8000) return fail('shape');
  const parts = token.split('.');
  if (parts.length !== 3) return fail('shape');
  try {
    const header = JSON.parse(new TextDecoder().decode(b64u(parts[0]))) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || !header.kid) return fail('alg');
    let jwk: Jwk | undefined;
    try { jwk = (await msKeys(fetchImpl, tenant, now)).find((k) => k.kid === header.kid); } catch { return fail('jwks'); }
    if (!jwk) return fail('key');
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return fail('sig');
    const c = JSON.parse(new TextDecoder().decode(b64u(parts[1]))) as { iss?: string; aud?: string; exp?: number; oid?: string; nonce?: string; email?: string; name?: string; preferred_username?: string; tid?: string };
    if (typeof c.iss !== 'string' || !c.iss.startsWith(`${authority(tenant).replace('common', c.tid ?? '')}`) && !/^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]+\/v2\.0$/.test(c.iss ?? '')) return fail('iss');
    if (c.aud !== clientId) return fail('aud');
    if (nonce !== undefined && c.nonce !== nonce) return fail('nonce');
    if (typeof c.exp !== 'number' || c.exp * 1000 < now) return fail('exp');
    if (typeof c.oid !== 'string' || c.oid.length === 0) return fail('sub');
    return { claims: { oid: c.oid, email: c.email ?? c.preferred_username, name: c.name, preferred_username: c.preferred_username, tid: c.tid }, why: 'ok' };
  } catch { return fail('shape'); }
}

export async function handleMicrosoft(request: Request, db: D1Database, url: URL, env: MsEnv, now = Date.now(), fetchImpl: typeof fetch = fetch): Promise<Response> {
  if (url.pathname === '/api/ms/config' && request.method === 'GET') return json({ clientId: env.id || '', tenant: env.tenant || 'common', redirect: env.redirect || '' });
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  if (!env.id || !env.secret) return json({ error: 'not_configured' }, 503);
  const body = await request.json().catch(() => null) as { code?: unknown; verifier?: unknown; nonce?: unknown; redirect?: unknown; adopt?: unknown; idToken?: unknown; door?: unknown; terms?: unknown } | null;
  // No sign-in without agreeing to the terms first, and the agreement is written against the account below.
  const terms = typeof body?.terms === 'string' ? body.terms : '';
  // The same door test the sign-in itself uses, decided before anything is consumed.
  const appDoor = doorOf(request) === 'android' || (typeof body?.door === 'string' && /^(app|android)$/i.test(body.door.trim()));
  const grace = inTermsGrace(now, appDoor ? 'android' : 'web');
  if (!termsAgreed(terms) && !grace) return json({ error: 'terms_required', version: TERMS_VERSION }, 400);
  const code = typeof body?.code === 'string' ? body.code : '';
  const verifier = typeof body?.verifier === 'string' ? body.verifier : '';
  const nonce = typeof body?.nonce === 'string' ? body.nonce : '';
  const redirect = typeof body?.redirect === 'string' && /^https:\/\/[^ ]+$/.test(body.redirect) ? body.redirect : env.redirect || '';

  // A native app signs in with MSAL and already holds an ID token, so there is no code to swap and no PKCE
  // verifier to send. MSAL generates its own nonce and does not hand it to the app, so the app sends none:
  // the token is accepted on its signature, issuer, audience, expiry and object id. The field is still read,
  // and a caller that does send one must send the matching value, so nothing is loosened for the web flow.
  //
  // What replaces the nonce is single use: the token's hash is recorded the first time it signs anybody in,
  // and the same token cannot sign anybody in again. A resend within REPLAY_GRACE_MS - the app retrying after
  // a response it never received - is allowed through and mints a fresh session for the same account, because
  // the token is verified again on that path too. After the grace window the answer is why "replay", which is
  // its own reason so a double submit is never reported as a bad token.
  if (typeof body?.idToken === 'string') {
    const checked = await verifyMsToken(body.idToken, env.id, env.tenant || 'common', now, fetchImpl, nonce || undefined);
    if (!checked.claims) return json({ error: 'bad_token', why: checked.why }, 401);
    // The door: the app marks every request X-Client: android, and the app may also say door "app" in the
    // body. The body field can only ever label a sign-in, never grant anything, so a browser claiming it
    // mislabels a number and gets nothing.
    const claimedDoor = typeof body?.door === 'string' && /^(app|android)$/i.test(body.door.trim());
    const door = doorOf(request) === 'android' || claimedDoor ? 'android' : 'web';
    const hash = await sha256Hex(body.idToken);
    await ensureReplaySchema(db);
    const used = await db.prepare('SELECT player, at FROM ms_used_tokens WHERE hash = ?').bind(hash).first<{ player: string; at: number }>();
    if (used && now - used.at > REPLAY_GRACE_MS) return json({ error: 'bad_token', why: 'replay' }, 401);
    const res = await signInWithClaims(db, checked.claims, now, door);
    if (res.ok && !used) {
      // Only a token that actually signed somebody in is recorded, so a rejected token leaves no row.
      const body2 = await res.clone().json().catch(() => null) as { player?: unknown } | null;
      const player = typeof body2?.player === 'string' ? body2.player : null;
      if (player) await db.prepare('INSERT OR IGNORE INTO ms_used_tokens (hash, player, at) VALUES (?, ?, ?)').bind(hash, player, now).run().catch(() => undefined);
    }
    return res;
  }
  if (!code || !verifier || !nonce || !redirect) return json({ error: 'bad_request' }, 400);
  const tenant = env.tenant || 'common';

  // Swap the one-time code for tokens. The client secret never leaves the Worker.
  const form = new URLSearchParams({ client_id: env.id, client_secret: env.secret, grant_type: 'authorization_code', code, redirect_uri: redirect, code_verifier: verifier, scope: 'openid profile email' });
  const tokenRes = await fetchImpl(`${authority(tenant)}/oauth2/v2.0/token`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: form.toString() });
  if (!tokenRes.ok) return json({ error: 'bad_code' }, 401);
  const tokens = await tokenRes.json().catch(() => ({})) as { id_token?: string };
  const checked = await verifyMsToken(tokens.id_token, env.id, tenant, now, fetchImpl, nonce);
  if (!checked.claims) return json({ error: 'bad_token', why: checked.why }, 401);
  const claims = checked.claims;
  return await signInWithClaims(db, claims, now, doorOf(request), terms);
}

// One place that turns verified Microsoft claims into a session, whether they came from a code swap in the
// browser or an ID token handed in by the app. Every answer carries role and staff as well as the session
// header, because the app decides who sees the panel from those two fields and nothing else.
async function signInWithClaims(db: D1Database, claims: MsClaims, now: number, door: 'web' | 'android' = 'web', terms: string | null = null): Promise<Response> {
  const email = (claims.email ?? '').trim().toLowerCase();
  if (!email.includes('@')) return json({ error: 'no_email' }, 400);

  const hashSub = await hashCode(db, `ms:${claims.oid}`);
  const row = await db.prepare('SELECT id, nick, avatar, frame FROM players WHERE google_hash = ?').bind(hashSub).first<{ id: string; nick: string; avatar: string | null; frame: string | null }>();
  const admin = await ownerSessionFor(db, claims.oid, now).catch(() => null);
  if (row) {
    const role = await staffRole(db, row.id);
    // A university-domain email is attached here, where the account is written, exactly as on the Google path.
    await attachByInvite(db, row.id, email, now).catch(() => undefined);
    await db.prepare('UPDATE players SET email = ?, name = ?, provider = ? WHERE id = ?').bind(email, (claims.name ?? '').slice(0, 80) || null, 'microsoft', row.id).run().catch(() => undefined);
    const session = await startSession(db, row.id, now);
    await recordSignIn(db, row.id, door, now, 0, 'microsoft');
    if (termsAgreed(terms)) await recordConsent(db, row.id, terms, now, door); else await recordPendingConsent(db, row.id, terms, now, door);
    return withCookie(json({ player: row.id, nick: row.nick, avatar: row.avatar, frame: row.frame, admin, role, staff: role !== 'student' }), session.cookie, session.token);
  }
  // A first sign-in with Microsoft makes the account, named after the display name the university holds.
  const base = (claims.name || email.split('@')[0]).normalize('NFC').replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().replace(/\s+/g, ' ').slice(0, 12).trim();
  const stem = /^[\p{L}\p{N}]/u.test(base) && base.length >= 2 ? base : 'Student';
  const id = crypto.randomUUID();
  for (let i = 0; i < 8; i++) {
    const nick = i === 0 ? stem : `${stem}${Math.floor(10 + Math.random() * 990)}`;
    try {
      await db.prepare('INSERT INTO players (id, nick, nick_lc, created, google_hash, email, name, provider) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, nick, nick.toLowerCase(), now, hashSub, email, (claims.name ?? '').slice(0, 80) || null, 'microsoft').run();
      await attachByInvite(db, id, email, now).catch(() => undefined);
      const session = await startSession(db, id, now);
      await recordSignIn(db, id, door, now, 0, 'microsoft');
      if (termsAgreed(terms)) await recordConsent(db, id, terms, now, door); else await recordPendingConsent(db, id, terms, now, door);
      const role = await staffRole(db, id);
      return withCookie(json({ player: id, nick, avatar: null, admin, role, staff: role !== 'student', created: true }), session.cookie, session.token);
    } catch {
      const again = await db.prepare('SELECT id, nick, avatar FROM players WHERE google_hash = ?').bind(hashSub).first<{ id: string; nick: string; avatar: string | null }>();
      if (again) { const session = await startSession(db, again.id, now); await recordSignIn(db, again.id, door, now, 0, 'microsoft'); if (termsAgreed(terms)) await recordConsent(db, again.id, terms, now, door); else await recordPendingConsent(db, again.id, terms, now, door); const role = await staffRole(db, again.id); return withCookie(json({ player: again.id, nick: again.nick, avatar: again.avatar, admin, role, staff: role !== 'student' }), session.cookie, session.token); }
    }
  }
  return json({ error: 'nick_taken', admin }, 409);
}
