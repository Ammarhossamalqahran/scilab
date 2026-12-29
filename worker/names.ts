import type { D1Database } from './types';

// Names that belong to the site's owner and its doctors. They are not reserved by string alone: the
// check lets the owner keep them (players.owner is tied to his Google identity), and refuses everyone
// else, so nobody can post a score or rename themselves into his name.
const RESERVED = ['owner', 'admin', 'mijharak', 'مجهرك', 'مجهرك:'];

export async function isReservedNick(db: D1Database, nickLc: string): Promise<boolean> {
  if (RESERVED.includes(nickLc)) return true;
  // A doctor's exam account name is reserved too, taken from the exam accounts that have the doctor role.
  const doctor = await db.prepare("SELECT 1 AS x FROM exam_accounts WHERE role = 'doctor' AND lower(email) LIKE ? LIMIT 1").bind(`${nickLc}@%`).first<{ x: number }>().catch(() => null);
  return !!doctor;
}

// True when this player is the owner (players.owner = 1), which only his own Google sign-in sets.
export async function isOwner(db: D1Database, player: string): Promise<boolean> {
  const row = await db.prepare('SELECT owner FROM players WHERE id = ?').bind(player).first<{ owner: number | null }>();
  return row?.owner === 1;
}

// The site has two ranks above a student: the owner (players.owner, set only by his own sign-in) and a
// doctor (an exam account with role 'doctor' whose email is the one this player signed in with). Staff may
// take a name that pretends to be the administration; a student may not. The obscene-word list is not a
// rank question and applies to everyone, the owner included.
export type StaffRole = 'owner' | 'doctor' | 'uni_admin' | 'student';

// The one place the site decides what rank an account has. The name screen, the profile response and the
// sign-in responses all read this, so a client cannot end up with a different idea from the server.
export async function staffRole(db: D1Database, player: string, now = Date.now()): Promise<StaffRole> {
  const row = await db.prepare('SELECT owner, email FROM players WHERE id = ?').bind(player).first<{ owner: number | null; email: string | null }>();
  if (row?.owner === 1) return 'owner';
  // A university admin runs its own panel and nothing else: this rank must never reach the site panel.
  // The column is read on its own and a missing one reads as "no university": this runs on every sign-in and
  // every panel call, so a database that has not been through the university migration yet must still let
  // people in rather than answering 500 everywhere.
  const uniId = await db.prepare('SELECT university_id FROM players WHERE id = ?').bind(player)
    .first<{ university_id: string | null }>().then((r) => r?.university_id ?? null, () => null);
  if (uniId) {
    const uni = await db.prepare('SELECT admin_player, active, expires FROM universities WHERE id = ?').bind(uniId).first<{ admin_player: string | null; active: number; expires: number }>().catch(() => null);
    if (uni && uni.admin_player === player && uni.active === 1 && uni.expires > now) return 'uni_admin';
  }
  if (!row?.email) return 'student';
  // A doctor is a promoted email in exam_roles (exam.ts writes it); the older exam_accounts role column
  // is checked too, so an account promoted before that table existed is still staff.
  const email = row.email.toLowerCase();
  const promoted = await db.prepare("SELECT 1 AS x FROM exam_roles WHERE email_lc = ? AND role = 'doctor' LIMIT 1").bind(email).first<{ x: number }>().catch(() => null);
  if (promoted) return 'doctor';
  const doctor = await db.prepare("SELECT 1 AS x FROM exam_accounts WHERE role = 'doctor' AND lower(email) = ? LIMIT 1").bind(email).first<{ x: number }>().catch(() => null);
  return doctor ? 'doctor' : 'student';
}

// Site staff, explicitly. A university admin is deliberately not in this set: it has its own panel, and
// `role !== 'student'` would have handed it role promotion and winner messages.
export async function isStaff(db: D1Database, player: string): Promise<boolean> {
  const role = await staffRole(db, player);
  return role === 'owner' || role === 'doctor';
}

export async function nickBlocked(db: D1Database, player: string, nickLc: string): Promise<boolean> {
  if (!(await isReservedNick(db, nickLc))) return false;
  return !(await isStaff(db, player));
}

// ---------------------------------------------------------------------------
// Name screening. A display name is the one thing a student can put in front of everyone else, so the
// server checks it before storing it: nothing that pretends to be the site's administration, and nothing
// obscene. The stored name is never rewritten — the checks only decide whether to accept it.
//
// The comparison runs on a normalised copy, because the obvious spellings are not the ones that get used:
// leet digits, Arabic letter variants, tatweel, zero-width characters, spaces and punctuation all collapse
// to the same plain letters before anything is compared.

const AR_DIACRITICS = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const ZERO_WIDTH = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g;
const LEET: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '@': 'a', '$': 's', '!': 'i', '|': 'l' };

export function normaliseNick(raw: string): string {
  let s = raw.normalize('NFKC').toLowerCase();
  s = s.replace(AR_DIACRITICS, '').replace(ZERO_WIDTH, '').replace(/\u0640/g, ''); // harakat, zero-width, tatweel
  s = s.replace(/[أإآٱ]/g, 'ا').replace(/[ىئ]/g, 'ي').replace(/ؤ/g, 'و').replace(/ة/g, 'ه').replace(/[ک]/g, 'ك').replace(/[ی]/g, 'ي');
  s = s.replace(/[013457@$!|]/g, (c) => LEET[c] ?? c);
  s = s.replace(/[^\p{L}\p{N}]/gu, '');
  s = s.replace(/(.)\1+/gu, '$1'); // aaddmmiinn -> admin
  return s;
}

// Names that pretend to be the administration, in both languages and their common misspellings.
const IMPERSONATION = ['admin', 'administrator', 'owner', 'ادمن', 'ادمين', 'مالك', 'اونر', 'الاداره'];

// Data-driven so it can grow without touching the logic. Everything is written already normalised
// (lowercase, Arabic variants unified, no tatweel or diacritics).
const PROFANITY = [
  // Arabic
  'شرموط', 'شرموطه', 'عرص', 'قحبه', 'قحب', 'كسم', 'كسمك', 'طيز', 'خول', 'لبوه', 'متناك', 'منيك', 'نيك',
  'زبر', 'زبي', 'احا', 'عاهر', 'عاهره', 'ديوث', 'خرا', 'خراء', 'وسخ',
  // English
  'fuck', 'fucking', 'shit', 'bitch', 'cunt', 'dick', 'cock', 'pussy', 'whore', 'slut', 'nigger', 'nigga',
  'asshole', 'bastard', 'rape', 'sex', 'porn', 'horny', 'nude', 'naked',
];

// Short entries are matched as the whole name only, so a real name that happens to contain three letters
// in a row is not refused. Four letters or more are matched anywhere inside the name.
function hits(normalised: string, word: string): boolean {
  const w = normaliseNick(word);
  if (!w) return false;
  return w.length >= 4 ? normalised.includes(w) : normalised === w;
}

export type NickVerdict = { code: 'nick_impersonation' | 'nick_profanity'; messageAr: string } | null;

export function screenNick(raw: string): NickVerdict {
  const n = normaliseNick(raw);
  if (!n) return null;
  if (IMPERSONATION.some((word) => hits(n, word))) {
    return { code: 'nick_impersonation', messageAr: 'الاسم ده محجوز للإدارة. اختار اسم تاني.' };
  }
  if (PROFANITY.some((word) => hits(n, word))) {
    return { code: 'nick_profanity', messageAr: 'الاسم فيه كلمة مرفوضة. اختار اسم تاني.' };
  }
  return null;
}
