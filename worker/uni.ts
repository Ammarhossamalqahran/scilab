import type { D1Database, Env } from './types';
import { requireSession, sessionPlayer } from './session';
import { authorize, staffIdentity } from './admin';
import { sendMail } from './mail';
import { notifyAdmin } from './adminPush';
import { staffRole } from './names';

// The university plan. A university subscribes, the owner issues a code carrying the two quotas, and the
// account that redeems the code becomes that university's admin: it adds and detaches its own doctors and
// students, and nothing outside its own row. Membership is a link on the player, never a copy of the person,
// so detaching takes away the entitlement and leaves the account alone.
export const UNI_WARN_DAYS = 30;
// A logo is stored as a data URL in D1, exactly like the profile photos, because the Worker has no R2 bucket
// and adding one for a 30 KB image would be a second thing to keep in sync. The app crops it to a square
// before upload, so every university's mark renders the same way in the same slot.
export const MAX_LOGO_CHARS = 60_000;
const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'; // no look-alikes: a code gets read off a screen
const MAX_LIMIT = 100000;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
export function ensureUniSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS universities (id TEXT PRIMARY KEY, name TEXT NOT NULL, code TEXT NOT NULL UNIQUE, contact_email TEXT, doctors_limit INTEGER NOT NULL, students_limit INTEGER NOT NULL, active INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, expires INTEGER NOT NULL, admin_player TEXT, warn_sent INTEGER, warn_for INTEGER, updated INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS universities_code ON universities (code)').run();
    await db.prepare('ALTER TABLE players ADD COLUMN university_id TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE players ADD COLUMN uni_role TEXT').run().then(() => undefined, () => undefined);
    await db.prepare('CREATE INDEX IF NOT EXISTS players_university ON players (university_id) WHERE university_id IS NOT NULL').run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE universities ADD COLUMN logo TEXT').run().then(() => undefined, () => undefined);
    // Domains are their own table: a university usually has several, and a domain belongs to one university.
    await db.prepare('CREATE TABLE IF NOT EXISTS university_domains (domain TEXT PRIMARY KEY, university_id TEXT NOT NULL, created INTEGER NOT NULL)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS university_domains_uni ON university_domains (university_id)').run();
    // The list the university is paying for, by email, written before the account exists. A domain proves
    // which university an email claims; this row proves the university wants that person.
    await db.prepare('CREATE TABLE IF NOT EXISTS university_members (id TEXT PRIMARY KEY, university_id TEXT NOT NULL, email_lc TEXT NOT NULL, role TEXT NOT NULL, added_by TEXT, added_at INTEGER NOT NULL, player_id TEXT, attached_at INTEGER, UNIQUE (university_id, email_lc))').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS university_members_email ON university_members (email_lc)').run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

// Sixteen characters from a 31-letter alphabet: about eighty bits, which is a password, not a guess.
function newCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

export type University = { id: string; name: string; code: string; contact_email: string | null; doctors_limit: number; students_limit: number; active: number; created: number; expires: number; admin_player: string | null; warn_sent: number | null; warn_for: number | null; updated: number };

const live = (u: University | null, now: number): boolean => !!u && u.active === 1 && u.expires > now;

// The one place that answers "is this account paid for". Today the site is free, so everybody is entitled;
// the university branch is explicit so that the day a paid plan exists, this is the only function to change.
export async function entitled(db: D1Database, player: string, now = Date.now()): Promise<{ entitled: boolean; reason: 'free' | 'university' | 'expired_university' }> {
  const row = await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(player).first<{ university_id: string | null }>().catch(() => null);
  if (!row?.university_id) return { entitled: true, reason: 'free' };
  const uni = await db.prepare('SELECT * FROM universities WHERE id = ?').bind(row.university_id).first<University>().catch(() => null);
  return live(uni, now) ? { entitled: true, reason: 'university' } : { entitled: false, reason: 'expired_university' };
}

// The quota is the pre-registered list, not the signed-in accounts: an email the university entered holds
// its slot until the university takes it out, whether or not that person has installed the app yet. The
// dashboard shows both numbers so "used" is never mistaken for "active".
async function quotas(db: D1Database, uniId: string): Promise<{ doctors: number; students: number; doctorsAttached: number; studentsAttached: number }> {
  const rows = await db.prepare("SELECT role, COUNT(*) AS n, SUM(CASE WHEN attached_at IS NOT NULL THEN 1 ELSE 0 END) AS a FROM university_members WHERE university_id = ? GROUP BY role").bind(uniId).all<{ role: string; n: number; a: number | null }>();
  const pick = (r: string, k: 'n' | 'a') => (rows.results ?? []).find((x) => x.role === r)?.[k] ?? 0;
  return { doctors: pick('doctor', 'n'), students: pick('student', 'n'), doctorsAttached: pick('doctor', 'a'), studentsAttached: pick('student', 'a') };
}

// The caller's university, and whether the caller is its admin. A member whose university expired keeps the
// link but loses everything the link gave: the admin panel and the entitlement.
async function callerUni(db: D1Database, player: string, now: number): Promise<{ uni: University; isAdmin: boolean } | { error: Response }> {
  const row = await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(player).first<{ university_id: string | null }>();
  if (!row?.university_id) return { error: json({ error: 'no_university' }, 404) };
  const uni = await db.prepare('SELECT * FROM universities WHERE id = ?').bind(row.university_id).first<University>();
  if (!uni) return { error: json({ error: 'no_university' }, 404) };
  if (!live(uni, now)) return { error: json({ error: 'university_expired' }, 403) };
  return { uni, isAdmin: uni.admin_player === player };
}

export async function handleUni(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureUniSchema(db);
  const path = url.pathname;

  // POST /api/uni/redeem {code}: the account that redeems becomes the university's admin.
  if (path === '/api/uni/redeem' && request.method === 'POST') {
    const auth = await requireSession(request, db, undefined, now);
    if ('response' in auth) return auth.response;
    const player = auth.player;
    const body = await request.json().catch(() => null) as { code?: unknown } | null;
    const code = typeof body?.code === 'string' ? body.code.trim().toLowerCase() : '';
    if (!/^[a-z2-9]{10,24}$/.test(code)) return json({ error: 'bad_code' }, 400);
    const uni = await db.prepare('SELECT * FROM universities WHERE code = ?').bind(code).first<University>();
    if (!uni) return json({ error: 'bad_code' }, 404);
    if (uni.active !== 1) return json({ error: 'university_inactive' }, 403);
    if (uni.expires <= now) return json({ error: 'code_expired' }, 410);
    if (uni.admin_player && uni.admin_player !== player) return json({ error: 'admin_taken' }, 409);
    const mine = await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(player).first<{ university_id: string | null }>();
    if (mine?.university_id && mine.university_id !== uni.id) return json({ error: 'already_in_university' }, 409);
    await db.prepare('UPDATE universities SET admin_player = ?, updated = ? WHERE id = ?').bind(player, now, uni.id).run();
    await db.prepare("UPDATE players SET university_id = ?, uni_role = 'admin' WHERE id = ?").bind(uni.id, player).run();
    return json({ ok: true, university: { name: uni.name, doctorsLimit: uni.doctors_limit, studentsLimit: uni.students_limit, expires: uni.expires } });
  }

  // GET /api/uni/logo/:id: the university's mark, public like any logo on any site. No session: the app draws
  // it on a signed-out screen too.
  const logoMatch = path.match(/^\/api\/uni\/logo\/([0-9a-f-]{36})$/);
  if (logoMatch && request.method === 'GET') {
    const row = await db.prepare('SELECT logo FROM universities WHERE id = ?').bind(logoMatch[1]).first<{ logo: string | null }>();
    if (!row?.logo) return new Response('not found', { status: 404 });
    const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(row.logo);
    if (!m) return new Response('not found', { status: 404 });
    const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
    return new Response(bin, { headers: { 'content-type': m[1], 'cache-control': 'public, max-age=86400', 'x-content-type-options': 'nosniff' } });
  }

  const auth = await requireSession(request, db, url.searchParams.get('player') ?? '', now);
  if ('response' in auth) return auth.response;
  const player = auth.player;

  // GET /api/uni/state: the admin's own numbers.
  if (path === '/api/uni/state' && request.method === 'GET') {
    const mine = await callerUni(db, player, now);
    if ('error' in mine) return mine.error;
    if (!mine.isAdmin) return json({ error: 'not_uni_admin' }, 403);
    const used = await quotas(db, mine.uni.id);
    // Absolute numbers and an absolute timestamp: the app formats the countdown itself so it ticks without
    // a server call, and shows "حاطط 500 وفاضل 500" from used/remaining rather than computing it.
    return json({
      name: mine.uni.name,
      doctorsLimit: mine.uni.doctors_limit, doctorsUsed: used.doctors, doctorsRemaining: Math.max(0, mine.uni.doctors_limit - used.doctors), doctorsAttached: used.doctorsAttached,
      studentsLimit: mine.uni.students_limit, studentsUsed: used.students, studentsRemaining: Math.max(0, mine.uni.students_limit - used.students), studentsAttached: used.studentsAttached,
      expires: mine.uni.expires, now, active: mine.uni.active === 1,
      logo: mine.uni.logo ? `/api/uni/logo/${mine.uni.id}` : null,
    });
  }

  // POST /api/uni/logo {image}: the finished square, cropped by the app. Same rule as the profile photos:
  // the real bytes are checked, not the label, and the size cap is enforced here rather than trusted.
  if (path === '/api/uni/logo' && request.method === 'POST') {
    const mine = await callerUni(db, player, now);
    if ('error' in mine) return mine.error;
    if (!mine.isAdmin) return json({ error: 'not_uni_admin' }, 403);
    const body = await request.json().catch(() => null) as { image?: unknown } | null;
    const image = typeof body?.image === 'string' ? body.image : '';
    if (image.length > MAX_LOGO_CHARS) return json({ error: 'too_large', max: MAX_LOGO_CHARS }, 413);
    const m = /^data:(image\/(?:png|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(image);
    if (!m) return json({ error: 'bad_image' }, 400);
    let bin: string;
    try { bin = atob(m[2]); } catch { return json({ error: 'bad_image' }, 400); }
    if (bin.length < 200) return json({ error: 'bad_image' }, 400);
    const png = bin.charCodeAt(0) === 0x89 && bin.charCodeAt(1) === 0x50;
    const jpeg = bin.charCodeAt(0) === 0xff && bin.charCodeAt(1) === 0xd8 && bin.charCodeAt(2) === 0xff;
    if (!png && !jpeg) return json({ error: 'bad_image' }, 400);
    await db.prepare('UPDATE universities SET logo = ?, updated = ? WHERE id = ?').bind(image, now, mine.uni.id).run();
    return json({ ok: true, logo: `/api/uni/logo/${mine.uni.id}`, bytes: bin.length });
  }

  // GET /api/uni/members: this university's people, and nobody else's.
  if (path === '/api/uni/members' && request.method === 'GET') {
    const mine = await callerUni(db, player, now);
    if ('error' in mine) return mine.error;
    if (!mine.isAdmin) return json({ error: 'not_uni_admin' }, 403);
    const rows = await db.prepare('SELECT m.id, m.email_lc, m.role, m.added_at, m.player_id, m.attached_at, p.nick AS nick FROM university_members m LEFT JOIN players p ON p.id = m.player_id WHERE m.university_id = ? ORDER BY m.added_at DESC LIMIT 5000').bind(mine.uni.id).all<{ id: string; email_lc: string; role: string; added_at: number; player_id: string | null; attached_at: number | null; nick: string | null }>();
    return json({ members: (rows.results ?? []).map((r) => ({ email: r.email_lc, role: r.role, addedAt: r.added_at, player: r.player_id, nick: r.nick, attached: r.attached_at !== null, attachedAt: r.attached_at })) });
  }

  // GET /api/uni/lookup?nick=: find an account to attach. Only accounts that belong to no university, so a
  // search can never surface somebody else's student.
  if (path === '/api/uni/lookup' && request.method === 'GET') {
    const mine = await callerUni(db, player, now);
    if ('error' in mine) return mine.error;
    if (!mine.isAdmin) return json({ error: 'not_uni_admin' }, 403);
    const q = (url.searchParams.get('nick') ?? '').trim().toLowerCase();
    if (q.length < 2) return json({ candidates: [] });
    const rows = await db.prepare('SELECT id, nick FROM players WHERE nick_lc LIKE ? AND (university_id IS NULL OR university_id = ?) ORDER BY nick LIMIT 20').bind(`${q}%`, mine.uni.id).all<{ id: string; nick: string }>();
    return json({ candidates: (rows.results ?? []).map((r) => ({ player: r.id, nick: r.nick })) });
  }

  // POST /api/uni/member {emails:[...]|email|nick, role, action}: pre-register the people the university is
  // paying for, or take one out. The list is by email and exists before the account does; a nick is accepted
  // for someone whose email is not on the university's domain.
  if (path === '/api/uni/member' && request.method === 'POST') {
    const mine = await callerUni(db, player, now);
    if ('error' in mine) return mine.error;
    if (!mine.isAdmin) return json({ error: 'not_uni_admin' }, 403);
    const body = await request.json().catch(() => null) as { email?: unknown; emails?: unknown; nick?: unknown; role?: unknown; action?: unknown } | null;
    const role = body?.role === 'doctor' ? 'doctor' : body?.role === 'student' ? 'student' : null;
    const action = body?.action === 'detach' ? 'detach' : body?.action === 'add' || body?.action === undefined ? 'add' : null;
    if (!role || !action) return json({ error: 'bad_request' }, 400);
    const clean = (v: unknown) => typeof v === 'string' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v.trim().toLowerCase()) ? v.trim().toLowerCase() : '';
    const list = Array.isArray(body?.emails) ? (body!.emails as unknown[]).map(clean).filter(Boolean).slice(0, 2000) : [];
    const single = clean(body?.email);
    const emails = single ? [single] : list;
    const nick = typeof body?.nick === 'string' ? body.nick.trim().toLowerCase() : '';

    if (action === 'detach') {
      const target = emails[0] ?? '';
      if (!target) return json({ error: 'bad_request' }, 400);
      // Only this university's own list, and never its admin.
      const row = await db.prepare('SELECT player_id FROM university_members WHERE university_id = ? AND email_lc = ?').bind(mine.uni.id, target).first<{ player_id: string | null }>();
      if (!row) return json({ error: 'not_yours' }, 404);
      if (row.player_id && row.player_id === mine.uni.admin_player) return json({ error: 'is_admin' }, 409);
      await db.prepare('DELETE FROM university_members WHERE university_id = ? AND email_lc = ?').bind(mine.uni.id, target).run();
      if (row.player_id) await db.prepare('UPDATE players SET university_id = NULL, uni_role = NULL WHERE id = ? AND university_id = ?').bind(row.player_id, mine.uni.id).run();
      return json({ ok: true, action: 'detach', email: target });
    }

    // A nick add is for a person whose email is not on the university's domain: find the account and use its
    // email if it has one, otherwise key the row on the player id so the quota still counts a person.
    if (!emails.length && nick) {
      const p = await db.prepare('SELECT id, email FROM players WHERE nick_lc = ?').bind(nick).first<{ id: string; email: string | null }>();
      if (!p) return json({ error: 'no_such_player' }, 404);
      emails.push(p.email ? p.email.toLowerCase() : `id:${p.id}`);
    }
    if (!emails.length) return json({ error: 'bad_request' }, 400);

    const used = await quotas(db, mine.uni.id);
    const limit = role === 'doctor' ? mine.uni.doctors_limit : mine.uni.students_limit;
    let taken = role === 'doctor' ? used.doctors : used.students;
    let added = 0, already = 0, refused = 0;
    for (const email of emails) {
      const exists = await db.prepare('SELECT id FROM university_members WHERE university_id = ? AND email_lc = ?').bind(mine.uni.id, email).first();
      if (exists) { already += 1; continue; }
      if (taken >= limit) { refused += 1; continue; }
      // An account for this email may already exist: attach it the moment the row is written.
      const acct = email.startsWith('id:') ? await db.prepare('SELECT id FROM players WHERE id = ?').bind(email.slice(3)).first<{ id: string }>() : await db.prepare('SELECT id FROM players WHERE lower(email) = ?').bind(email).first<{ id: string }>();
      const free = acct ? await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(acct.id).first<{ university_id: string | null }>() : null;
      const attachable = !!acct && !free?.university_id;
      await db.prepare('INSERT INTO university_members (id, university_id, email_lc, role, added_by, added_at, player_id, attached_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), mine.uni.id, email, role, player, now, attachable ? acct!.id : null, attachable ? now : null).run();
      if (attachable) await db.prepare('UPDATE players SET university_id = ?, uni_role = ? WHERE id = ?').bind(mine.uni.id, role, acct!.id).run();
      taken += 1; added += 1;
    }
    if (!added && refused) return json({ error: 'limit_reached', quota: role === 'doctor' ? 'doctors' : 'students', limit, used: taken }, 409);
    return json({ ok: true, action: 'add', role, added, alreadyInList: already, refusedForQuota: refused, used: taken, limit });
  }

  // GET /api/uni/me: what a signed-in person can show about their university. Two separate rules live here and
  // must never be read as one: a domain only says which university an email claims, and being on that
  // university's list is what attaches an account. Missing from the list is NOT a refusal - the person signs in
  // as a normal student, unattached, and gets one short line to act on. Nobody is ever blocked for being
  // absent from a list.
  if (path === '/api/uni/me' && request.method === 'GET') {
    const row = await db.prepare('SELECT university_id, uni_role, email FROM players WHERE id = ?').bind(player).first<{ university_id: string | null; uni_role: string | null; email: string | null }>();
    if (row?.university_id) {
      const uni = await db.prepare('SELECT name, logo, active, expires FROM universities WHERE id = ?').bind(row.university_id).first<{ name: string; logo: string | null; active: number; expires: number }>();
      if (uni) return json({ university: { name: uni.name, logo: uni.logo ? `/api/uni/logo/${row.university_id}` : null, role: row.uni_role ?? 'student', active: uni.active === 1 && uni.expires > now } });
    }
    const email = row?.email ?? '';
    const domain = email.includes('@') ? email.split('@').pop()!.toLowerCase() : '';
    if (domain) {
      const claim = await db.prepare('SELECT u.name AS name FROM university_domains d JOIN universities u ON u.id = d.university_id WHERE d.domain = ?').bind(domain).first<{ name: string }>().catch(() => null);
      // Signed in, not on the list: not blocked, just told, in the owner's own register, what to do next.
      if (claim) return json({
        university: null,
        invited: false,
        claimedBy: claim.name,
        messageAr: `لو جامعتك مشتركة، كلّم اللي بيدير حساب الجامعة عندكم وهو يضيفك. (${claim.name})`,
      });
    }
    return json({ university: null, invited: null });
  }

  return json({ error: 'not_found' }, 404);
}

// Owner side: create or edit a university, and see every one with its numbers.
export async function handleAdminUniversities(request: Request, db: D1Database, url: URL, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  await ensureUniSchema(db);

  if (url.pathname === '/api/admin/universities' && request.method === 'GET') {
    const rows = await db.prepare('SELECT * FROM universities ORDER BY created DESC LIMIT 200').all<University>();
    const out = [];
    for (const u of rows.results ?? []) {
      const used = await quotas(db, u.id);
      out.push({ id: u.id, name: u.name, code: u.code, contactEmail: u.contact_email, doctorsLimit: u.doctors_limit, studentsLimit: u.students_limit, doctorsUsed: used.doctors, studentsUsed: used.students, active: u.active === 1, created: u.created, expires: u.expires, expired: u.expires <= now, adminPlayer: u.admin_player, warnSent: u.warn_sent });
    }
    return json({ universities: out });
  }

  if (url.pathname === '/api/admin/university' && request.method === 'POST') {
    const body = await request.json().catch(() => null) as { id?: unknown; name?: unknown; code?: unknown; contactEmail?: unknown; doctorsLimit?: unknown; studentsLimit?: unknown; active?: unknown; expires?: unknown; adminPlayer?: unknown } | null;
    const id = typeof body?.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
    const num = (v: unknown) => (Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_LIMIT ? v as number : null);
    const by = await staffIdentity(request, db, now);

    if (id) {
      // Edit: only the fields sent, so raising one limit never disturbs the other.
      const before = await db.prepare('SELECT * FROM universities WHERE id = ?').bind(id).first<University>();
      if (!before) return json({ error: 'no_university' }, 404);
      const name = typeof body?.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : before.name;
      const contact = typeof body?.contactEmail === 'string' ? body.contactEmail.trim().toLowerCase().slice(0, 160) : before.contact_email;
      const doctors = num(body?.doctorsLimit) ?? before.doctors_limit;
      const students = num(body?.studentsLimit) ?? before.students_limit;
      const active = typeof body?.active === 'boolean' ? (body.active ? 1 : 0) : before.active;
      const expires = Number.isFinite(Number(body?.expires)) && Number(body?.expires) > 0 ? Math.floor(Number(body?.expires)) : before.expires;
      const admin = body?.adminPlayer === null ? null : typeof body?.adminPlayer === 'string' && /^[0-9a-f-]{36}$/.test(body.adminPlayer) ? body.adminPlayer : before.admin_player;
      // A new term re-arms the expiry warning; nothing else does.
      const warnFor = expires !== before.expires ? null : before.warn_for;
      const warnSent = expires !== before.expires ? null : before.warn_sent;
      await db.prepare('UPDATE universities SET name = ?, contact_email = ?, doctors_limit = ?, students_limit = ?, active = ?, expires = ?, admin_player = ?, warn_for = ?, warn_sent = ?, updated = ? WHERE id = ?')
        .bind(name, contact, doctors, students, active, expires, admin, warnFor, warnSent, now, id).run();
      if (admin && admin !== before.admin_player) await db.prepare("UPDATE players SET university_id = ?, uni_role = 'admin' WHERE id = ?").bind(id, admin).run();
      return json({ ok: true, id });
    }

    const name = typeof body?.name === 'string' ? body.name.trim().slice(0, 120) : '';
    const doctors = num(body?.doctorsLimit);
    const students = num(body?.studentsLimit);
    const expires = Math.floor(Number(body?.expires));
    if (!name || doctors === null || students === null || !Number.isFinite(expires) || expires <= now) return json({ error: 'bad_request' }, 400);
    const contact = typeof body?.contactEmail === 'string' && body.contactEmail.includes('@') ? body.contactEmail.trim().toLowerCase().slice(0, 160) : null;
    const domains = Array.isArray(body?.domains) ? (body!.domains as unknown[]).filter((d): d is string => typeof d === 'string').map((d) => d.trim().toLowerCase().replace(/^@/, '')).filter((d) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d)).slice(0, 20) : [];
    // The owner types the name and the two limits; the code is always generated here.
    const code = newCode();
    const taken = await db.prepare('SELECT id FROM universities WHERE code = ?').bind(code).first();
    if (taken) return json({ error: 'code_taken' }, 409);
    const newId = crypto.randomUUID();
    await db.prepare('INSERT INTO universities (id, name, code, contact_email, doctors_limit, students_limit, active, created, expires, admin_player, warn_sent, warn_for, updated) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, NULL, NULL, NULL, ?)')
      .bind(newId, name, code, contact, doctors, students, now, expires, now).run();
    for (const d of domains) await db.prepare('INSERT INTO university_domains (domain, university_id, created) VALUES (?, ?, ?) ON CONFLICT(domain) DO NOTHING').bind(d, newId, now).run().catch(() => undefined);
    return json({ ok: true, university: { id: newId, name, code, doctorsLimit: doctors, studentsLimit: students, expires, contactEmail: contact, domains, createdBy: by } });
  }

  // POST /api/admin/university/code {id}: a fresh code for a university that already exists. The code lives on
  // the university row and nowhere else, so writing a new one kills the old one in the same instant, and it
  // changes nothing about the accounts: being attached is a fact about the account, not about the code. No
  // date is attached to a code either: what stops new redemptions is the subscription lapsing, which is read
  // from the university on every redeem.
  if (url.pathname === '/api/admin/university/code' && request.method === 'POST') {
    // Issuing or replacing a code is the owner's alone: a university admin adds and removes its own people and
    // stops there, and a doctor is not the owner either. Enforced here, not by hiding a button, so a session
    // that was not meant to do this cannot do it however it asks. The admin key is the owner's own secret and
    // keeps working, exactly as it does for the rest of the panel.
    const sessionish = !!request.headers.get('x-session-token') || (request.headers.get('x-admin-key') ?? '').startsWith('gs.');
    if (sessionish) {
      const who = await sessionPlayer(request, db, now).catch(() => null);
      const rank = who ? await staffRole(db, who).catch(() => 'student' as const) : 'student';
      if (rank !== 'owner') return json({ error: 'owner_only' }, 403);
    }
    const body = await request.json().catch(() => null) as { id?: unknown } | null;
    const id = typeof body?.id === 'string' && /^[0-9a-f-]{36}$/.test(body.id) ? body.id : null;
    if (!id) return json({ error: 'bad_request' }, 400);
    const uni = await db.prepare('SELECT id FROM universities WHERE id = ?').bind(id).first<{ id: string }>();
    if (!uni) return json({ error: 'no_university' }, 404);
    let code = newCode();
    for (let i = 0; i < 5; i++) {
      const taken = await db.prepare('SELECT id FROM universities WHERE code = ?').bind(code).first();
      if (!taken) break;
      code = newCode();
    }
    await db.prepare('UPDATE universities SET code = ?, updated = ? WHERE id = ?').bind(code, now, id).run();
    return json({ ok: true, id, code });
  }

  return json({ error: 'not_found' }, 404);
}

// A sign-in joins a university only when both facts line up: the domain says which university the email
// claims, and the university's own list says it wants that person. A domain alone is not a right to enter -
// and being missing from the list is not a reason to refuse anybody: that account simply stays a normal
// student, and /api/uni/me gives it one line to act on.
export async function attachByInvite(db: D1Database, player: string, email: string | null, now = Date.now()): Promise<'attached' | 'not_invited' | 'none'> {
  if (!email || !email.includes('@')) return 'none';
  const emailLc = email.trim().toLowerCase();
  const domain = emailLc.split('@').pop() || '';
  if (!domain) return 'none';
  await ensureUniSchema(db);
  const claim = await db.prepare('SELECT d.university_id AS id, u.active AS active, u.expires AS expires FROM university_domains d JOIN universities u ON u.id = d.university_id WHERE d.domain = ?').bind(domain).first<{ id: string; active: number; expires: number }>().catch(() => null);
  if (!claim || claim.active !== 1 || claim.expires <= now) return 'none';
  const me = await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(player).first<{ university_id: string | null }>();
  if (!me) return 'none';
  if (me.university_id) return me.university_id === claim.id ? 'attached' : 'none';
  const row = await db.prepare('SELECT id, role, player_id FROM university_members WHERE university_id = ? AND email_lc = ?').bind(claim.id, emailLc).first<{ id: string; role: string; player_id: string | null }>();
  if (!row) return 'not_invited';
  if (row.player_id && row.player_id !== player) return 'none';
  await db.prepare('UPDATE university_members SET player_id = ?, attached_at = ? WHERE id = ?').bind(player, now, row.id).run();
  await db.prepare('UPDATE players SET university_id = ?, uni_role = ? WHERE id = ?').bind(claim.id, row.role, player).run();
  return 'attached';
}

// The daily sweep: universities inside the warning window that have not been warned about this term.
// With no mail provider configured nothing is stamped, so the warning is not lost — it waits for the key.
export async function sweepUniWarnings(db: D1Database, env: Env, now = Date.now()): Promise<{ checked: number; warned: number; failed: number; unconfigured: number }> {
  await ensureUniSchema(db);
  const soon = now + UNI_WARN_DAYS * 86400_000;
  const rows = await db.prepare('SELECT * FROM universities WHERE active = 1 AND expires > ? AND expires <= ? AND (warn_for IS NULL OR warn_for != expires)').bind(now, soon).all<University>();
  let warned = 0, failed = 0, unconfigured = 0;
  for (const u of rows.results ?? []) {
    const to = u.contact_email;
    if (!to) { failed += 1; continue; }
    const days = Math.max(1, Math.round((u.expires - now) / 86400_000));
    const res = await sendMail(env, to, `Mijharak: اشتراك ${u.name} بيخلص`, `اشتراك الجامعة (${u.name}) على منصة مجهرك بيخلص خلال ${days} يوم.\n\nللتجديد أو الاستفسار، رد على الإيميل ده.\n\nمجهرك`);
    if (res.sent) { await db.prepare('UPDATE universities SET warn_sent = ?, warn_for = ?, updated = ? WHERE id = ?').bind(now, u.expires, now, u.id).run(); warned += 1; }
    else if (res.reason === 'not_configured') unconfigured += 1;
    else failed += 1;
  }
  // No mail provider yet: the warning still has to exist, so it goes to the owner's devices and is stamped
  // the same way, which keeps it to one message per term rather than one every morning.
  if (unconfigured > 0) {
    await notifyAdmin(db, 'review', now).catch(() => undefined);
    for (const u of rows.results ?? []) {
      if (u.contact_email) continue;
      await db.prepare('UPDATE universities SET warn_sent = ?, warn_for = ?, updated = ? WHERE id = ?').bind(now, u.expires, now, u.id).run().catch(() => undefined);
    }
  }
  return { checked: (rows.results ?? []).length, warned, failed, unconfigured };
}
