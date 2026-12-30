import type { D1Database } from './types';
import { ipHash } from './leaderboard';
import { sessionPlayer } from './session';
import { evaluate } from './achievements';

// Exam accounts, quizzes and attempts.
//
// Rules the server owns, so the browser cannot decide them:
// - every account starts as a student; only the owner (admin session) can make one a doctor;
// - a doctor types the quiz's entry password, and only its PBKDF2 hash is stored (never returned);
// - the right answers never leave the server with the questions: /start sends the questions with the
//   options shuffled and no `right`, and scoring happens here on submit;
// - one attempt per student per opening: the unique key is (quiz, round, account), and the doctor
//   reopens a quiz by bumping the round, which keeps the old rows as history.

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_QUESTIONS = 60;
const MAX_TITLE = 120;

type Role = 'student' | 'doctor';
type Account = { id: string; email: string; role: Role };
type Question = { id: string; prompt: string; options: string[]; right: number; images?: string[]; approved?: boolean };

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const PBKDF2_ROUNDS = 100_000; // Workers rejects PBKDF2 above 100,000 iterations (NotSupportedError)
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: PBKDF2_ROUNDS, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$${PBKDF2_ROUNDS}$${b64(salt.buffer)}$${b64(bits)}`;
}

export async function checkPassword(password: string, stored: string): Promise<boolean> {
  const [kind, rounds, salt, hash] = stored.split('$');
  if (kind !== 'pbkdf2' || !rounds || !salt || !hash) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: unb64(salt), iterations: Number(rounds), hash: 'SHA-256' }, key, 256);
  const a = new Uint8Array(bits), b = unb64(hash);
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}

let ready: Promise<void> | null = null;
export function ensureExamSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // One cheap read first. The full setup is eight CREATE statements plus eleven ALTER attempts, which
    // cost about two seconds on a cold isolate and are only needed on a fresh database. The probe asks
    // about the newest artifacts: the gate nonce table and the two newest attempt/quiz columns. If it
    // cannot answer, or anything is missing, the full setup below runs exactly as before.
    const probe = await db.prepare(
      "SELECT (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'exam_gate_nonces') AS nonce_tbl, (SELECT COUNT(*) FROM pragma_table_info('quizzes') WHERE name = 'away_limit') AS away_col, (SELECT COUNT(*) FROM pragma_table_info('quiz_attempts') WHERE name = 'asn') AS asn_col, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'exam_control') AS ctl_tbl, (SELECT COUNT(*) FROM pragma_table_info('quiz_attempts') WHERE name = 'unguarded') AS unguarded_col, (SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'exam_gate_keys_door') AS door_tbl",
    ).first<{ nonce_tbl: number; away_col: number; asn_col: number; ctl_tbl: number; unguarded_col: number; door_tbl: number }>().catch(() => null);
    if (probe && probe.nonce_tbl > 0 && probe.away_col > 0 && probe.asn_col > 0 && probe.ctl_tbl > 0 && probe.unguarded_col > 0 && probe.door_tbl > 0) return;
    await db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS exam_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL, email_lc TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student', created INTEGER NOT NULL)"),
    db.prepare('CREATE TABLE IF NOT EXISTS exam_sessions (h TEXT PRIMARY KEY, account_id TEXT NOT NULL, exp INTEGER NOT NULL)'),
    // Who may act as a doctor, by email. The account itself is the ordinary site account; this table only
    // says which of those accounts the owner has promoted.
    db.prepare('CREATE TABLE IF NOT EXISTS exam_roles (email_lc TEXT PRIMARY KEY, role TEXT NOT NULL, created INTEGER NOT NULL)'),
    // Exam night: the guard mode and the open flag per quiz, so the switch is not a deploy.
    db.prepare('CREATE TABLE IF NOT EXISTS exam_control (quiz_id TEXT PRIMARY KEY, gate_mode TEXT, open INTEGER, at INTEGER NOT NULL, by TEXT)'),
    db.prepare("CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, doctor_id TEXT NOT NULL, title TEXT NOT NULL, pw TEXT NOT NULL, questions TEXT NOT NULL, rounds INTEGER NOT NULL DEFAULT 1, open INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 900, status TEXT NOT NULL DEFAULT 'draft')"),
    db.prepare('CREATE TABLE IF NOT EXISTS quiz_attempts (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL, round INTEGER NOT NULL, account_id TEXT NOT NULL, started INTEGER NOT NULL, submitted INTEGER, score INTEGER, total INTEGER NOT NULL, events TEXT)'),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS quiz_attempt_once ON quiz_attempts (quiz_id, round, account_id)'),
    // The exam extension proves itself with a keypair it makes on install. The server pins the public key
    // to the account on first use, and each start needs a fresh single-use nonce signed by that key.
    db.prepare('CREATE TABLE IF NOT EXISTS exam_gate_keys (player TEXT PRIMARY KEY, pub TEXT NOT NULL, created INTEGER NOT NULL)'),
    // One pinned key per account per door. A student who sat with the extension and then moves to the app
    // must not have one door's key refuse the other's signature; each door keeps its own pin, and both are
    // recorded on the attempt so the doctor can see where it was kept alive from.
    db.prepare('CREATE TABLE IF NOT EXISTS exam_gate_keys_door (player TEXT NOT NULL, kind TEXT NOT NULL, pub TEXT NOT NULL, created INTEGER NOT NULL, PRIMARY KEY (player, kind))'),
    db.prepare('CREATE TABLE IF NOT EXISTS exam_gate_nonces (nonce TEXT PRIMARY KEY, player TEXT NOT NULL, quiz TEXT NOT NULL, expires INTEGER NOT NULL)'),
    ]);
    {
    for (const col of ['seconds INTEGER NOT NULL DEFAULT 900', "status TEXT NOT NULL DEFAULT 'draft'"]) await db.prepare(`ALTER TABLE quizzes ADD COLUMN ${col}`).run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN late INTEGER').run().then(() => undefined, () => undefined);
    // Exam night: did this attempt start without the guard signing? Only set when the quiz is in 'warn'.
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN unguarded INTEGER').run().then(() => undefined, () => undefined);
    // The guard's paper trail on one attempt: the last signed heartbeat and the flags it reported.
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN last_beat INTEGER').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN flags TEXT').run().then(() => undefined, () => undefined);
    // Away time, the answers as of the last beat, and the network the attempt came from: the budget that
    // closes a paper, what the student had written when it closed, and the collusion grouping.
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN away_ms INTEGER').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN answers TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN closed TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN ip TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN asn INTEGER').run().then(() => undefined, () => undefined);
    // How long a student may be away from the paper before it closes. The doctor sees it on the results.
    await db.prepare('ALTER TABLE quizzes ADD COLUMN away_limit INTEGER').run().then(() => undefined, () => undefined);
    }
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

async function rateLimited(db: D1Database, request: Request, kind: string, limit: number, windowMs: number, now: number): Promise<boolean> {
  await db.prepare('CREATE TABLE IF NOT EXISTS code_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  const ip = await ipHash(request);
  const n = await db.prepare('SELECT COUNT(*) AS n FROM code_rl WHERE kind = ? AND ip = ? AND at > ?').bind(kind, ip, now - windowMs).first<{ n: number }>();
  if ((n?.n ?? 0) >= limit) return true;
  await db.prepare('INSERT INTO code_rl (kind, ip, at) VALUES (?, ?, ?)').bind(kind, ip, now).run();
  return false;
}

// The exam user is the ordinary site account: a live session plus the email the provider verified at
// sign-in. No separate exam password, no separate exam session. A doctor is simply an account whose email
// the owner has promoted in exam_roles.
async function currentAccount(request: Request, db: D1Database, now: number): Promise<Account | null> {
  const player = await sessionPlayer(request, db, now);
  if (!player) return null;
  const row = await db.prepare('SELECT id, email FROM players WHERE id = ?').bind(player).first<{ id: string; email: string | null }>();
  if (!row?.email) return null; // signed in, but no verified email on the account yet
  const email = row.email.trim().toLowerCase();
  const role = await db.prepare('SELECT role FROM exam_roles WHERE email_lc = ?').bind(email).first<{ role: Role }>();
  return { id: row.id, email: row.email, role: role?.role === 'doctor' ? 'doctor' : 'student' };
}

const validPassword = (v: unknown): v is string => typeof v === 'string' && v.length >= 8 && v.length <= 200;

// A question the doctor wrote: the pictures it asks about (ones already on the site, or ones uploaded
// from their device and kept as data URLs), the prompt, four options, which one is right, and whether
// the doctor has approved it. Drafts are stored but never served to a student.
const MAX_IMAGES = 6;
const MAX_IMAGE_CHARS = 400_000; // ~300 KB per picture
const MAX_QUIZ_CHARS = 1_500_000; // a whole quiz, so one row stays small
const IMAGE_OK = /^(data:image\/(png|jpeg|jpg|webp);base64,|\/|https:\/\/)/;

function cleanQuestion(input: unknown, fallbackId: string): Question | null {
  const q = input as Partial<Question> | null;
  if (!q || typeof q.prompt !== 'string' || !q.prompt.trim() || q.prompt.length > 400) return null;
  if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => typeof o !== 'string' || !o.trim() || o.length > 200)) return null;
  if (typeof q.right !== 'number' || !Number.isInteger(q.right) || q.right < 0 || q.right > 3) return null;
  // A question can carry several pictures; the old single `image` field is read as a one-picture list so
  // anything saved before this change keeps working.
  const incoming = Array.isArray(q.images) ? q.images : typeof (q as { image?: unknown }).image === 'string' ? [(q as { image?: unknown }).image] : [];
  if (incoming.length > MAX_IMAGES) return null;
  const images: string[] = [];
  for (const candidate of incoming) {
    if (typeof candidate !== 'string' || !candidate) continue;
    if (!IMAGE_OK.test(candidate) || candidate.length > MAX_IMAGE_CHARS) return null;
    images.push(candidate);
  }
  return { id: String(q.id ?? fallbackId).slice(0, 60), prompt: q.prompt.trim(), options: q.options.map((o) => o.trim()), right: q.right, images, approved: q.approved === true };
}

function cleanQuestions(input: unknown): Question[] | null {
  if (!Array.isArray(input) || input.length > MAX_QUESTIONS) return null;
  const out: Question[] = [];
  for (const raw of input) {
    const q = cleanQuestion(raw, String(out.length));
    if (!q) return null;
    out.push(q);
  }
  return JSON.stringify(out).length > MAX_QUIZ_CHARS ? null : out;
}

const approvedOnly = (questions: Question[]) => questions.filter((q) => q.approved);
const quizRow = (r: { id: string; title: string; rounds: number; open: number; created: number; questions: string; status?: string }) => ({
  id: r.id, title: r.title, round: r.rounds, open: !!r.open, created: r.created, status: r.status ?? 'draft', count: approvedOnly(JSON.parse(r.questions) as Question[]).length,
});

// ---- extension gate -------------------------------------------------------------------------------
// The page's own check is decoration: anyone can call /start with curl. Here the server asks for a
// signature over a nonce it issued for this account and this quiz, made by a key the extension keeps in
// its own storage. The key is pinned per account, so a signature copied from another student is useless.
// It is a real lock on the direct API call. It is not proctoring: a student who opens their own extension
// storage can lift the private key.
function b64urlToBytes(s: string): Uint8Array | null {
  if (typeof s !== 'string' || !s || s.length > 4096) return null;
  try {
    const b = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const out = new Uint8Array(b.length);
    for (let i = 0; i < b.length; i++) out[i] = b.charCodeAt(i);
    return out;
  } catch { return null; }
}

// ---- network guard --------------------------------------------------------------------------------
// Cloudflare tells the Worker which network the request came from. A maintained list of VPN and hosting
// networks is refused at the door. This catches the ordinary case, not a determined one: a residential
// proxy, a self-hosted exit, or a provider not on the list still gets through.
const VPN_ASNS = new Set([
  9009, 212238, 202425, 206092, 51852, 136787, 8100, 29802, 3223, 46475, 63023, 397423, 209103, 200373, 61317, 174, 49505,
]);
const VPN_ORG = /(nordvpn|expressvpn|surfshark|proton\s?vpn|mullvad|windscribe|private internet access|pia vpn|ipvanish|cyberghost|hotspot shield|purevpn|torguard|datacamp|m247|digitalocean|hetzner|ovh|vultr|linode|contabo|choopa|leaseweb|psychz|colocrossing|hostwinds|oracle cloud|amazon data services)/i;

type CfProps = { asn?: number; asOrganization?: string; country?: string; colo?: string; city?: string };

function networkVerdict(request: Request, client: { tz?: unknown; lang?: unknown; webrtc?: unknown } | null): { block: boolean; reason: string; flags: Record<string, unknown> } {
  const cf = ((request as Request & { cf?: CfProps }).cf ?? {}) as CfProps;
  const asn = typeof cf.asn === 'number' ? cf.asn : 0;
  const org = typeof cf.asOrganization === 'string' ? cf.asOrganization : '';
  const country = typeof cf.country === 'string' ? cf.country : '';
  const flags: Record<string, unknown> = { asn, org: org.slice(0, 60), country, colo: cf.colo ?? '' };
  let block = false;
  let reason = '';
  if (asn && VPN_ASNS.has(asn)) { block = true; reason = 'vpn_asn'; }
  else if (org && VPN_ORG.test(org)) { block = true; reason = 'vpn_org'; }
  // Timezone and language that do not fit the IP country are a flag, not a refusal: a student abroad is
  // not cheating, and phones report odd locales.
  const tz = typeof client?.tz === 'string' ? client.tz : '';
  const lang = typeof client?.lang === 'string' ? client.lang : '';
  const EG = /^(africa\/cairo|egypt)$/i;
  if (country === 'EG' && tz && !EG.test(tz)) flags.tzMismatch = tz.slice(0, 40);
  if (country === 'EG' && lang && !/^ar/i.test(lang) && !/^en/i.test(lang)) flags.langMismatch = lang.slice(0, 12);
  // The extension asks WebRTC what the browser thinks its own addresses are. A public address that is not
  // the one Cloudflare saw means something sits in between; no address at all means WebRTC was blocked.
  const ips = Array.isArray(client?.webrtc) ? (client?.webrtc as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, 8) : [];
  const pub = (request.headers.get('cf-connecting-ip') ?? '').trim();
  const isPublic = (ip: string) => !!ip && !/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|::1|fe80:|fc|fd)/i.test(ip);
  const publicIps = ips.filter(isPublic);
  if (ips.length === 0) flags.webrtcNone = true;
  if (pub && publicIps.some((ip) => ip !== pub)) flags.webrtcMismatch = publicIps.slice(0, 2).join(',');
  return { block, reason, flags };
}

const randomHex = (bytes: number) => [...crypto.getRandomValues(new Uint8Array(bytes))].map((b) => b.toString(16).padStart(2, '0')).join('');

async function verifyGateSignature(pubB64: string, message: string, sigB64: string): Promise<boolean> {
  const pub = b64urlToBytes(pubB64);
  const sig = b64urlToBytes(sigB64);
  if (!pub || !sig) return false;
  try {
    const key = await crypto.subtle.importKey('spki', pub, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, sig, new TextEncoder().encode(message));
  } catch { return false; }
}

type GateProof = { nonce?: unknown; sig?: unknown; pub?: unknown };

// Which door a request came through: the browser extension ('ext') or the Android app ('app'). The app
// marks every request X-Client: android. A browser claiming that marker only chooses which pin slot it is
// checked against - a signature still has to verify against a key already pinned in that slot.
type Door = 'ext' | 'app';
const doorOf = (request: Request): Door => ((request.headers.get('x-client') ?? '').trim().toLowerCase() === 'android' ? 'app' : 'ext');

async function pinnedKey(db: D1Database, player: string, door: Door, now: number): Promise<string | null> {
  const row = await db.prepare('SELECT pub FROM exam_gate_keys_door WHERE player = ? AND kind = ?').bind(player, door).first<{ pub: string }>().catch(() => null);
  if (row) return row.pub;
  if (door !== 'ext') return null;
  // An account pinned before the per-door table existed keeps the key it already had: that key was made by
  // the extension, so it belongs in the extension slot, and it is copied there once.
  const old = await db.prepare('SELECT pub FROM exam_gate_keys WHERE player = ?').bind(player).first<{ pub: string }>().catch(() => null);
  if (!old) return null;
  await db.prepare('INSERT OR IGNORE INTO exam_gate_keys_door (player, kind, pub, created) VALUES (?, ?, ?, ?)').bind(player, 'ext', old.pub, now).run().catch(() => undefined);
  return old.pub;
}

async function pinKey(db: D1Database, player: string, door: Door, pub: string, now: number): Promise<void> {
  await db.prepare('INSERT OR IGNORE INTO exam_gate_keys_door (player, kind, pub, created) VALUES (?, ?, ?, ?)').bind(player, door, pub, now).run().catch(() => undefined);
}

async function checkBeatSignature(db: D1Database, player: string, attemptId: string, proof: GateProof | null, now: number, door: Door = 'ext'): Promise<{ ok: boolean; reason: string }> {
  if (!proof || typeof proof.nonce !== 'string' || typeof proof.sig !== 'string' || typeof proof.pub !== 'string' || !proof.sig || !proof.pub) return { ok: false, reason: 'missing' };
  const nonce = proof.nonce;
  const row = await db.prepare('SELECT player, quiz, expires FROM exam_gate_nonces WHERE nonce = ?').bind(nonce).first<{ player: string; quiz: string; expires: number }>();
  await db.prepare('DELETE FROM exam_gate_nonces WHERE nonce = ?').bind(nonce).run().catch(() => undefined);
  if (!row || row.player !== player || row.quiz !== `beat:${attemptId}` || row.expires < now) return { ok: false, reason: 'nonce' };
  const pinned = await pinnedKey(db, player, door, now);
  if (pinned && pinned !== proof.pub) return { ok: false, reason: 'key' };
  if (!(await verifyGateSignature(proof.pub, `${nonce}:beat:${attemptId}:${player}`, proof.sig))) return { ok: false, reason: 'sig' };
  if (!pinned) await pinKey(db, player, door, proof.pub, now);
  return { ok: true, reason: '' };
}

async function checkGate(db: D1Database, player: string, quizId: string, proof: GateProof | null, now: number, door: Door = 'ext'): Promise<{ ok: boolean; reason: string }> {
  if (!proof || typeof proof.nonce !== 'string' || typeof proof.sig !== 'string' || typeof proof.pub !== 'string' || !proof.sig || !proof.pub) return { ok: false, reason: 'missing' };
  const nonce = proof.nonce;
  const row = await db.prepare('SELECT player, quiz, expires FROM exam_gate_nonces WHERE nonce = ?').bind(nonce).first<{ player: string; quiz: string; expires: number }>();
  // A nonce is spent whether or not it checks out, so a captured one cannot be tried again.
  await db.prepare('DELETE FROM exam_gate_nonces WHERE nonce = ?').bind(nonce).run().catch(() => undefined);
  if (!row || row.player !== player || row.quiz !== quizId || row.expires < now) return { ok: false, reason: 'nonce' };
  const pinned = await pinnedKey(db, player, door, now);
  if (pinned && pinned !== proof.pub) return { ok: false, reason: 'key' };
  if (!(await verifyGateSignature(proof.pub, `${nonce}:${quizId}:${player}`, proof.sig))) return { ok: false, reason: 'sig' };
  if (!pinned) await pinKey(db, player, door, proof.pub, now);
  return { ok: true, reason: '' };
}

export async function handleExam(request: Request, db: D1Database, url: URL, now = Date.now(), gateMode = 'enforce'): Promise<Response> {
  await ensureExamSchema(db);
  const path = url.pathname.replace(/^\/api\/exam/, '');
  const body = async () => (await request.json().catch(() => null)) as Record<string, unknown> | null;

  // Registering and logging in with an exam email and password are gone: an exam user is a signed-in site
  // account, so the only way in is the provider sign-in. The old endpoints answer plainly instead of 404,
  // so an old page says something useful rather than "not found".
  if ((path === '/register' || path === '/login') && request.method === 'POST') return json({ error: 'use_sign_in' }, 410);

  // POST /api/exam/logout: the site session is the exam session, so there is nothing separate to end here.
  if (path === '/logout' && request.method === 'POST') return json({ ok: true });

  const me = await currentAccount(request, db, now);

  // GET /api/exam/me
  if (path === '/me' && request.method === 'GET') {
    return me ? json({ account: { email: me.email, role: me.role } }) : json({ error: 'signed_out' }, 401);
  }

  // GET /api/exam/gate/challenge?quiz=<id>: a single-use nonce for the extension to sign. Bound to this
  // account and this quiz, good for two minutes, spent the moment it is presented.
  if (path === '/gate/challenge' && request.method === 'GET') {
    if (!me) return json({ error: 'signed_out' }, 401);
    const attempt = url.searchParams.get('attempt') ?? '';
    const quiz = attempt ? `beat:${attempt}` : (url.searchParams.get('quiz') ?? '');
    const nonce = randomHex(32);
    const expires = now + 120_000;
    await db.prepare('INSERT INTO exam_gate_nonces (nonce, player, quiz, expires) VALUES (?, ?, ?, ?)').bind(nonce, me.id, quiz, expires).run();
    await db.prepare('DELETE FROM exam_gate_nonces WHERE expires < ?').bind(now).run().catch(() => undefined);
    return json({ nonce, expires });
  }

  // GET /api/exam/quizzes: a student sees open quizzes (title and length only); a doctor sees their own.
  if (path === '/quizzes' && request.method === 'GET') {
    if (!me) return json({ error: 'signed_out' }, 401);
    if (me.role === 'doctor') {
      const rows = await db.prepare('SELECT id, title, rounds, open, created, questions, seconds, status FROM quizzes WHERE doctor_id = ? ORDER BY created DESC').bind(me.id).all<{ id: string; title: string; rounds: number; open: number; created: number; questions: string }>();
      const out = [];
      for (const r of rows.results) {
        const stats = await db.prepare('SELECT COUNT(*) AS n, MAX(score) AS best, AVG(score) AS avg FROM quiz_attempts WHERE quiz_id = ? AND round = ? AND submitted IS NOT NULL').bind(r.id, r.rounds).first<{ n: number; best: number | null; avg: number | null }>();
        // count and taken are what the app's list reads, so a doctor opening the app sees the same shape a
        // student does. taken is the doctor's own attempt, which a doctor cannot make, so it is false.
        const approved = approvedOnly(JSON.parse(r.questions) as Question[]).length;
        out.push({ ...quizRow(r), seconds: (r as { seconds?: number }).seconds ?? 900, attempts: stats?.n ?? 0, best: stats?.best ?? null, average: stats?.avg ?? null, count: approved, taken: false });
      }
      return json({ role: me.role, quizzes: out });
    }
    const rows = await db.prepare("SELECT q.id, q.title, q.rounds, q.questions, q.created, q.seconds, (SELECT COUNT(*) FROM quiz_attempts a WHERE a.quiz_id = q.id AND a.round = q.rounds AND a.account_id = ? AND a.submitted IS NOT NULL) AS mine FROM quizzes q WHERE q.open = 1 AND q.status = 'published' ORDER BY q.created DESC").bind(me.id).all<{ id: string; title: string; rounds: number; questions: string; created: number; mine: number }>();
    return json({ role: me.role, quizzes: rows.results.map((r) => ({ id: r.id, title: r.title, count: approvedOnly(JSON.parse(r.questions) as Question[]).length, created: r.created, seconds: (r as { seconds?: number }).seconds ?? 900, taken: r.mine > 0 })).filter((q) => q.count > 0) });
  }

  // POST /api/exam/quizzes (doctor) {title, password, seconds, questions?}: always starts as a draft.
  // Questions sent with it are stored as drafts too; nothing reaches a student until it is published.
  if (path === '/quizzes' && request.method === 'POST') {
    if (!me) return json({ error: 'signed_out' }, 401);
    if (me.role !== 'doctor') return json({ error: 'not_doctor' }, 403);
    if (await rateLimited(db, request, 'exam_create', 30, 3600_000, now)) return json({ error: 'rate_limited' }, 429);
    const b = await body();
    const title = typeof b?.title === 'string' ? b.title.trim().slice(0, MAX_TITLE) : '';
    const questions = cleanQuestions(b?.questions ?? []);
    if (!title || !questions) return json({ error: 'bad_quiz' }, 400);
    if (!validPassword(b?.password)) return json({ error: 'short_password' }, 400);
    const seconds = Math.min(Math.max(Number(b?.seconds) || 900, 60), 7200);
    const id = crypto.randomUUID();
    await db.prepare("INSERT INTO quizzes (id, doctor_id, title, pw, questions, rounds, open, created, seconds, status) VALUES (?, ?, ?, ?, ?, 1, 1, ?, ?, 'draft')")
      .bind(id, me.id, title, await hashPassword(b!.password as string), JSON.stringify(questions), now, seconds).run();
    return json({ ok: true, quiz: { id, title, count: approvedOnly(questions).length, draftCount: questions.length, round: 1, open: true, created: now, seconds, status: 'draft' } });
  }

  const quizMatch = path.match(/^\/quizzes\/([0-9a-f-]{36})(\/[a-z]+(?:\/\d+\/[a-z]+)?)?$/);
  if (quizMatch) {
    const [, quizId, action = ''] = quizMatch;
    const quiz = await db.prepare('SELECT id, doctor_id, title, pw, questions, rounds, open, created, seconds, status, away_limit FROM quizzes WHERE id = ?')
      .bind(quizId).first<{ id: string; doctor_id: string; title: string; pw: string; questions: string; rounds: number; open: number; created: number; seconds: number; status: string; away_limit: number | null }>();
    if (!quiz) return json({ error: 'no_quiz' }, 404);

    const owns = () => me && me.role === 'doctor' && me.id === quiz.doctor_id;
    const saveQuestions = async (questions: Question[]) => {
      if (JSON.stringify(questions).length > MAX_QUIZ_CHARS) return false;
      await db.prepare('UPDATE quizzes SET questions = ? WHERE id = ?').bind(JSON.stringify(questions), quiz.id).run();
      return true;
    };

    // GET /api/exam/quizzes/:id (doctor): the whole quiz for the builder, drafts and right answers included.
    if (action === '' && request.method === 'GET') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (!owns()) return json({ error: 'not_yours' }, 403);
      return json({
        quiz: { id: quiz.id, title: quiz.title, seconds: quiz.seconds ?? 900, status: quiz.status ?? 'draft', open: !!quiz.open, round: quiz.rounds },
        questions: JSON.parse(quiz.questions) as Question[],
      });
    }

    // POST /api/exam/quizzes/:id/question {index?, question}: add a question, or replace the one at index.
    // It is saved as a draft unless the doctor already approved it in the form.
    if (action === '/question' && request.method === 'POST') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (!owns()) return json({ error: 'not_yours' }, 403);
      const b = await body();
      const questions = JSON.parse(quiz.questions) as Question[];
      const index = typeof b?.index === 'number' && Number.isInteger(b.index) && b.index >= 0 && b.index < questions.length ? b.index : null;
      const clean = cleanQuestion(b?.question, crypto.randomUUID());
      if (!clean) return json({ error: 'bad_question' }, 400);
      if (index === null) {
        if (questions.length >= MAX_QUESTIONS) return json({ error: 'too_many' }, 409);
        questions.push(clean);
      } else {
        questions[index] = { ...clean, id: questions[index].id };
      }
      if (!(await saveQuestions(questions))) return json({ error: 'quiz_too_large' }, 413);
      return json({ ok: true, questions, index: index ?? questions.length - 1 });
    }

    // POST /api/exam/quizzes/:id/question/:index/remove | approve {approved?: boolean}
    const qAction = action.match(/^\/question\/(\d+)\/(remove|approve)$/);
    if (qAction && request.method === 'POST') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (!owns()) return json({ error: 'not_yours' }, 403);
      const questions = JSON.parse(quiz.questions) as Question[];
      const i = Number(qAction[1]);
      if (!Number.isInteger(i) || i < 0 || i >= questions.length) return json({ error: 'no_question' }, 404);
      if (qAction[2] === 'remove') questions.splice(i, 1);
      else {
        const b = await body();
        questions[i] = { ...questions[i], approved: b?.approved !== false };
      }
      if (!(await saveQuestions(questions))) return json({ error: 'quiz_too_large' }, 413);
      return json({ ok: true, questions });
    }

    // POST /api/exam/quizzes/:id/publish {publish: boolean}: the only switch that lets a student see it,
    // and it refuses while no question is approved.
    if (action === '/publish' && request.method === 'POST') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (!owns()) return json({ error: 'not_yours' }, 403);
      const b = await body();
      const publish = b?.publish !== false;
      const approved = approvedOnly(JSON.parse(quiz.questions) as Question[]).length;
      if (publish && approved === 0) return json({ error: 'nothing_approved' }, 409);
      await db.prepare('UPDATE quizzes SET status = ?, open = ? WHERE id = ?').bind(publish ? 'published' : 'draft', publish ? 1 : 0, quiz.id).run();
      return json({ ok: true, status: publish ? 'published' : 'draft', approved });
    }

    // POST /api/exam/quizzes/:id/state (doctor) {open?: boolean, reopen?: true}
    if (action === '/state' && request.method === 'POST') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (me.role !== 'doctor' || me.id !== quiz.doctor_id) return json({ error: 'not_yours' }, 403);
      const b = await body();
      if (b?.reopen === true) await db.prepare('UPDATE quizzes SET rounds = rounds + 1, open = 1 WHERE id = ?').bind(quiz.id).run();
      else if (typeof b?.open === 'boolean') await db.prepare('UPDATE quizzes SET open = ? WHERE id = ?').bind(b.open ? 1 : 0, quiz.id).run();
      const after = await db.prepare('SELECT rounds, open FROM quizzes WHERE id = ?').bind(quiz.id).first<{ rounds: number; open: number }>();
      return json({ ok: true, round: after?.rounds ?? quiz.rounds, open: !!(after?.open ?? quiz.open) });
    }

    // GET /api/exam/quizzes/:id/results (doctor): one row per submitted attempt.
    if (action === '/results' && request.method === 'GET') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (me.role !== 'doctor' || me.id !== quiz.doctor_id) return json({ error: 'not_yours' }, 403);
      const rows = await db.prepare('SELECT a.id, a.round, a.started, a.submitted, a.score, a.total, a.events, a.late, a.flags, a.away_ms, a.closed, a.ip, a.asn, p.email FROM quiz_attempts a LEFT JOIN players p ON p.id = a.account_id WHERE a.quiz_id = ? AND a.submitted IS NOT NULL ORDER BY a.submitted DESC')
        .bind(quiz.id).all<{ id: string; round: number; started: number; submitted: number; score: number; total: number; events: string | null; late: number | null; flags: string | null; away_ms: number | null; closed: string | null; ip: string | null; asn: number | null; email: string }>();
      // Same network, overlapping time: two students on one /24 behind one ASN within an hour of each
      // other. A flag for the doctor to look at, never an automatic failure: campus wifi and phone
      // networks put strangers on the same address every day.
      const groupKey = (r: { ip: string | null; asn: number | null }) => {
        const ip = (r.ip ?? '').split('.');
        if (ip.length !== 4) return '';
        return `${r.asn ?? 0}|${ip[0]}.${ip[1]}.${ip[2]}`;
      };
      const groups = new Map<string, typeof rows.results>();
      for (const r of rows.results) {
        const k = groupKey(r);
        if (!k) continue;
        groups.set(k, [...(groups.get(k) ?? []), r]);
      }
      const shared = new Set<string>();
      for (const list of groups.values()) {
        for (const a of list) for (const b of list) {
          if (a.id !== b.id && Math.abs((a.submitted ?? 0) - (b.submitted ?? 0)) < 3600_000) { shared.add(a.id); shared.add(b.id); }
        }
      }
      return json({
        quiz: { id: quiz.id, title: quiz.title, count: (JSON.parse(quiz.questions) as Question[]).length, round: quiz.rounds, open: !!quiz.open, seconds: quiz.seconds ?? 900, awayLimit: quiz.away_limit ?? 20 },
        results: rows.results.map((r) => {
          const ev = r.events ? (JSON.parse(r.events) as { tab?: number; fullscreen?: number }) : {};
          let fl: Record<string, unknown> = {};
          try { fl = r.flags ? (JSON.parse(r.flags) as Record<string, unknown>) : {}; } catch { fl = {}; }
          const n = (v: unknown) => Number(v) || 0;
          return {
            email: r.email, score: r.score, total: r.total, submitted: r.submitted, round: r.round,
            tabSwitches: Math.max(ev.tab ?? 0, n(fl.tab)), fullscreenExits: Math.max(ev.fullscreen ?? 0, n(fl.fullscreen)),
            copyAttempts: n(fl.copy), pasteAttempts: n(fl.paste), devtoolsOpen: !!fl.devtoolsOpen, pasteBlocked: !!fl.pasteBlocked,
            printAttempts: n(fl.print), downloadAttempts: n(fl.download), secondScreen: n(fl.screen) > 0,
            awaySeconds: Math.round((r.away_ms ?? 0) / 1000), closed: r.closed ?? '', sameNetwork: shared.has(r.id),
            late: !!r.late,
          };
        }),
      });
    }

    // POST /api/exam/quizzes/:id/start (student) {password}: checks the entry password, opens one attempt.
    if (action === '/start' && request.method === 'POST') {
      if (!me) return json({ error: 'signed_out' }, 401);
      if (me.role === 'doctor') return json({ error: 'doctor_cannot_take' }, 403);
      if (!quiz.open || quiz.status !== 'published') return json({ error: 'closed' }, 409);
      if (await rateLimited(db, request, 'exam_start', 30, 600_000, now)) return json({ error: 'rate_limited' }, 429);
      const b = await body();
      const net = networkVerdict(request, (b?.client ?? null) as { tz?: unknown; lang?: unknown; webrtc?: unknown } | null);
      if (gateMode === 'enforce' && net.block) return json({ error: 'network_refused', reason: net.reason }, 403);
      if (typeof b?.password !== 'string' || !(await checkPassword(b.password, quiz.pw))) return json({ error: 'bad_quiz_password' }, 403);
      // Exam night: the owner can flip a quiz to 'warn' or close it from the panel, per quiz, without a deploy.
      const control = await db.prepare('SELECT gate_mode, open FROM exam_control WHERE quiz_id = ?').bind(quiz.id).first<{ gate_mode: string | null; open: number | null }>().catch(() => null);
      if (control && control.open === 0) return json({ error: 'closed' }, 409);
      // The password gets a student through the door; the extension signature is what says the door is a
      // browser with the guard in it. 'warn' lets them in and records that they came without it; 'enforce' refuses.
      const effective = control?.gate_mode ?? gateMode;
      const mode = effective === 'enforce' ? 'enforce' : effective === 'off' ? 'off' : 'warn';
      let unguarded = 0;
      if (mode !== 'off') {
        const gate = await checkGate(db, me.id, quiz.id, (b?.gate ?? null) as GateProof | null, now, doorOf(request));
        if (!gate.ok) {
          if (mode === 'enforce') return json({ error: 'gate_required', reason: gate.reason }, 403);
          unguarded = 1;
        }
      }
      const existing = await db.prepare('SELECT id, submitted, score, total FROM quiz_attempts WHERE quiz_id = ? AND round = ? AND account_id = ?')
        .bind(quiz.id, quiz.rounds, me.id).first<{ id: string; submitted: number | null; score: number | null; total: number }>();
      if (existing?.submitted) return json({ error: 'already_taken', score: existing.score, total: existing.total }, 409);
      const id = existing?.id ?? crypto.randomUUID();
      if (!existing) {
        const cf = ((request as Request & { cf?: { asn?: number } }).cf ?? {}) as { asn?: number };
        await db.prepare('INSERT INTO quiz_attempts (id, quiz_id, round, account_id, started, total, last_beat, flags, away_ms, ip, asn, unguarded) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)')
          .bind(id, quiz.id, quiz.rounds, me.id, now, (JSON.parse(quiz.questions) as Question[]).length, now, JSON.stringify({ net: net.flags, door: doorOf(request) }), request.headers.get('cf-connecting-ip') ?? '', cf.asn ?? 0, unguarded).run();
      } else {
        await db.prepare('UPDATE quiz_attempts SET last_beat = ?, unguarded = CASE WHEN ? = 1 THEN 1 ELSE unguarded END WHERE id = ?').bind(now, unguarded, id).run();
      }
      // The questions leave without `right`, in a shuffled order, and with each question's options
      // shuffled too, so the answer key is not in the page.
      const approved = approvedOnly(JSON.parse(quiz.questions) as Question[]);
      if (approved.length === 0) return json({ error: 'closed' }, 409);
      const order = approved.sort(() => Math.random() - 0.5);
      const questions = order.map((q, i) => {
        const options = q.options.map((_, idx) => idx).sort(() => Math.random() - 0.5);
        return { n: i + 1, prompt: q.prompt, options: options.map((idx) => q.options[idx]), images: q.images ?? [] };
      });
      return json({ ok: true, attempt: id, title: quiz.title, seconds: quiz.seconds ?? 900, questions });
    }
  }

  // POST /api/exam/attempts/:id/beat {nonce, sig, pub, events}: the guard says it is still running.
  // Every beat is signed with the extension key over a fresh nonce bound to this attempt, so a script
  // without the extension cannot keep an attempt alive.
  const beatMatch = path.match(/^\/attempts\/([0-9a-f-]{36})\/beat$/);
  if (beatMatch && request.method === 'POST') {
    if (!me) return json({ error: 'signed_out' }, 401);
    const attemptId = beatMatch[1];
    const attempt = await db.prepare('SELECT id, quiz_id, account_id, submitted, last_beat, flags FROM quiz_attempts WHERE id = ?')
      .bind(attemptId).first<{ id: string; quiz_id: string; account_id: string; submitted: number | null; last_beat: number | null; flags: string | null }>();
    if (!attempt) return json({ error: 'no_attempt' }, 404);
    if (attempt.account_id !== me.id) return json({ error: 'not_yours' }, 403);
    if (attempt.submitted) return json({ error: 'already_submitted' }, 409);
    const b = await body();
    const mode = gateMode === 'enforce' ? 'enforce' : gateMode === 'off' ? 'off' : 'warn';
    const door = doorOf(request);
    const gate = mode === 'off' ? { ok: true, reason: '' } : await checkBeatSignature(db, me.id, attemptId, (b?.gate ?? null) as GateProof | null, now, door);
    if (!gate.ok && mode === 'enforce') return json({ error: 'gate_required', reason: gate.reason }, 403);
    const incoming = (b?.events ?? {}) as Record<string, unknown>;
    const num = (v: unknown) => Math.min(Math.max(Math.floor(Number(v) || 0), 0), 999);
    let flags: Record<string, unknown> = {};
    try { flags = JSON.parse(attempt.flags ?? '{}') as Record<string, unknown>; } catch { flags = {}; }
    // Away time: how long the paper sat unattended between two beats. The page reports the gap it saw;
    // the server also takes its own gap so a page that hides the time cannot shorten it.
    const prev = await db.prepare('SELECT last_beat, away_ms FROM quiz_attempts WHERE id = ?').bind(attemptId).first<{ last_beat: number | null; away_ms: number | null }>();
    const sinceBeat = prev?.last_beat ? Math.max(0, Math.min(now - prev.last_beat, 120_000)) : 0;
    const reportedAway = Math.min(Math.max(Math.floor(Number(incoming.awayMs) || 0), 0), 120_000);
    const away = Math.max(sinceBeat, reportedAway);
    const awayMs = (prev?.away_ms ?? 0) + away;
    const answers = Array.isArray(b?.answers) ? (b?.answers as unknown[]).slice(0, 500) : null;
    const merge = (key: string) => { flags[key] = Math.max(Number(flags[key]) || 0, num(incoming[key])); };
    for (const key of ['tab', 'fullscreen', 'copy', 'paste', 'devtools', 'blur', 'print', 'download', 'screen']) merge(key);
    if (!gate.ok) flags.unsigned = true;
    // Where the attempt was kept alive from, and whether both doors have ever been used for it.
    flags.door = door;
    if (flags.seenExt !== true && door === 'ext') flags.seenExt = true;
    if (flags.seenApp !== true && door === 'app') flags.seenApp = true;
    if (flags.seenExt === true && flags.seenApp === true) flags.twoDoors = true;
    if (incoming.devtools) flags.devtoolsOpen = true;
    if (incoming.pasteBlocked) flags.pasteBlocked = true;
    // The budget closes the paper: the answers as of this beat are kept, and the doctor sees why.
    const limit = ((await db.prepare('SELECT away_limit FROM quizzes WHERE id = ?').bind(attempt.quiz_id).first<{ away_limit: number | null }>())?.away_limit ?? 20) * 1000;
    const overBudget = mode === 'enforce' && limit > 0 && awayMs > limit;
    await db.prepare('UPDATE quiz_attempts SET last_beat = ?, flags = ?, away_ms = ?, answers = ?, submitted = CASE WHEN ? THEN ? ELSE submitted END, score = CASE WHEN ? THEN 0 ELSE score END, closed = CASE WHEN ? THEN ? ELSE closed END WHERE id = ?')
      .bind(now, JSON.stringify(flags), awayMs, answers ? JSON.stringify(answers) : null, overBudget ? 1 : 0, now, overBudget ? 1 : 0, overBudget ? 1 : 0, overBudget ? 'away_budget' : null, attemptId).run();
    return json({ ok: true, next: 15, awayMs, limit, closed: overBudget ? 'away_budget' : null });
  }

  // POST /api/exam/attempts/:id/submit {answers: number[], events: {tab, fullscreen}}
  const attemptMatch = path.match(/^\/attempts\/([0-9a-f-]{36})\/submit$/);
  if (attemptMatch && request.method === 'POST') {
    if (!me) return json({ error: 'signed_out' }, 401);
    const attemptId = attemptMatch[1];
    const attempt = await db.prepare('SELECT a.id, a.quiz_id, a.round, a.submitted, a.started, a.account_id, q.questions FROM quiz_attempts a JOIN quizzes q ON q.id = a.quiz_id WHERE a.id = ?')
      .bind(attemptId).first<{ id: string; quiz_id: string; round: number; submitted: number | null; started: number; account_id: string; questions: string }>();
    if (!attempt) return json({ error: 'no_attempt' }, 404);
    if (attempt.account_id !== me.id) return json({ error: 'not_yours' }, 403);
    if (attempt.submitted) return json({ error: 'already_submitted', score: null }, 409);
    // A paper whose guard stopped reporting is not accepted: the guard beats every 15 seconds, so a gap
    // over 45 seconds means it was removed, disabled, or the page was taken over.
    const beat = await db.prepare('SELECT last_beat FROM quiz_attempts WHERE id = ?').bind(attemptId).first<{ last_beat: number | null }>();
    const lastBeat = beat?.last_beat ?? null;
    if (gateMode === 'enforce' && lastBeat !== null && now - lastBeat > 45_000) {
      await db.prepare('UPDATE quiz_attempts SET submitted = ?, score = 0, late = 1 WHERE id = ?').bind(now, attempt.id).run().catch(() => undefined);
      return json({ error: 'heartbeat_lost' }, 409);
    }
    const b = await body();
    const answers = Array.isArray(b?.answers) ? b.answers : [];
    const questions = approvedOnly(JSON.parse(attempt.questions) as Question[]);
    // The options were shuffled on the way out, so a plain index comparison would be wrong: the client
    // sends the chosen option's text, and it counts when it matches the stored right answer's text.
    let score = 0;
    questions.forEach((q, i) => {
      const chosen = answers[i];
      if (typeof chosen === 'string' && chosen === q.options[q.right]) score += 1;
    });
    const ev = (b?.events ?? {}) as { tab?: unknown; fullscreen?: unknown };
    const events = { tab: Math.min(Number(ev.tab) || 0, 999), fullscreen: Math.min(Number(ev.fullscreen) || 0, 999) };
    const limit = (await db.prepare('SELECT seconds FROM quizzes WHERE id = ?').bind(attempt.quiz_id).first<{ seconds: number }>())?.seconds ?? 900;
    const late = now - attempt.started > (limit + 60) * 1000 ? 1 : 0;
    await db.prepare('UPDATE quiz_attempts SET submitted = ?, score = ?, events = ?, late = ? WHERE id = ?').bind(now, score, JSON.stringify(events), late, attempt.id).run();
    // A submitted exam is one of the deeds a badge is made of, and this is the moment it becomes true.
    await evaluate(db, attempt.account_id, now).catch(() => undefined);
    return json({ ok: true, score, total: questions.length });
  }

  return json({ error: 'not_found' }, 404);
}

// GET /api/admin/accounts (owner): every registered email with its role, for promoting a doctor.
export async function listExamAccounts(db: D1Database): Promise<{ email: string; role: Role; created: number; quizzes: number }[]> {
  await ensureExamSchema(db);
  const rows = await db.prepare("SELECT r.email_lc AS email, r.role AS role, r.created AS created, (SELECT COUNT(*) FROM quizzes q JOIN players p ON p.id = q.doctor_id WHERE p.email = r.email_lc) AS quizzes, (SELECT nick FROM players p WHERE p.email = r.email_lc LIMIT 1) AS nick FROM exam_roles r ORDER BY r.created DESC LIMIT 500")
    .all<{ email: string; role: Role; created: number; quizzes: number }>();
  return rows.results;
}

// POST /api/admin/role {email, role}: the only way a doctor exists.
export async function setExamRole(db: D1Database, email: string, role: Role, now = Date.now()): Promise<boolean> {
  await ensureExamSchema(db);
  const key = email.trim().toLowerCase();
  if (!EMAIL_RE.test(key) || key.length > 160) return false;
  // Promoting is a statement about an email, not about a row that has to exist first: the person may not
  // have signed in yet. The promotion applies the moment that email signs in.
  await db.prepare('INSERT INTO exam_roles (email_lc, role, created) VALUES (?, ?, ?) ON CONFLICT(email_lc) DO UPDATE SET role = excluded.role').bind(key, role, now).run();
  return true;
}
