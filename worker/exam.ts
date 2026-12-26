import type { D1Database } from './types';
import { ipHash } from './leaderboard';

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

const SESSION_MS = 30 * 86400_000;
const SESSION_PREFIX = 'ex.';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MAX_QUESTIONS = 60;
const MAX_TITLE = 120;

type Role = 'student' | 'doctor';
type Account = { id: string; email: string; role: Role };
type Question = { id: string; prompt: string; options: string[]; right: number; images?: string[]; approved?: boolean };

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));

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
  ready ??= db.batch([
    db.prepare("CREATE TABLE IF NOT EXISTS exam_accounts (id TEXT PRIMARY KEY, email TEXT NOT NULL, email_lc TEXT NOT NULL UNIQUE, pw TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'student', created INTEGER NOT NULL)"),
    db.prepare('CREATE TABLE IF NOT EXISTS exam_sessions (h TEXT PRIMARY KEY, account_id TEXT NOT NULL, exp INTEGER NOT NULL)'),
    db.prepare("CREATE TABLE IF NOT EXISTS quizzes (id TEXT PRIMARY KEY, doctor_id TEXT NOT NULL, title TEXT NOT NULL, pw TEXT NOT NULL, questions TEXT NOT NULL, rounds INTEGER NOT NULL DEFAULT 1, open INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, seconds INTEGER NOT NULL DEFAULT 900, status TEXT NOT NULL DEFAULT 'draft')"),
    db.prepare('CREATE TABLE IF NOT EXISTS quiz_attempts (id TEXT PRIMARY KEY, quiz_id TEXT NOT NULL, round INTEGER NOT NULL, account_id TEXT NOT NULL, started INTEGER NOT NULL, submitted INTEGER, score INTEGER, total INTEGER NOT NULL, events TEXT)'),
    db.prepare('CREATE UNIQUE INDEX IF NOT EXISTS quiz_attempt_once ON quiz_attempts (quiz_id, round, account_id)'),
  ]).then(async () => {
    for (const col of ['seconds INTEGER NOT NULL DEFAULT 900', "status TEXT NOT NULL DEFAULT 'draft'"]) await db.prepare(`ALTER TABLE quizzes ADD COLUMN ${col}`).run().then(() => undefined, () => undefined);
    await db.prepare('ALTER TABLE quiz_attempts ADD COLUMN late INTEGER').run().then(() => undefined, () => undefined);
  }).catch((e) => { ready = null; throw e; });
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

async function sessionToken(db: D1Database, accountId: string, now: number): Promise<string> {
  await db.prepare('DELETE FROM exam_sessions WHERE exp < ?').bind(now).run();
  const token = SESSION_PREFIX + hex(crypto.getRandomValues(new Uint8Array(32)).buffer);
  await db.prepare('INSERT INTO exam_sessions (h, account_id, exp) VALUES (?, ?, ?)').bind(await sha256(token), accountId, now + SESSION_MS).run();
  return token;
}

async function currentAccount(request: Request, db: D1Database, now: number): Promise<Account | null> {
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token.startsWith(SESSION_PREFIX)) return null;
  const row = await db.prepare('SELECT a.id AS id, a.email AS email, a.role AS role FROM exam_sessions s JOIN exam_accounts a ON a.id = s.account_id WHERE s.h = ? AND s.exp > ?')
    .bind(await sha256(token), now).first<Account>();
  return row ?? null;
}

const cleanEmail = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');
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

export async function handleExam(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  await ensureExamSchema(db);
  const path = url.pathname.replace(/^\/api\/exam/, '');
  const body = async () => (await request.json().catch(() => null)) as Record<string, unknown> | null;

  // POST /api/exam/register {email, password}
  if (path === '/register' && request.method === 'POST') {
    if (await rateLimited(db, request, 'exam_register', 10, 3600_000, now)) return json({ error: 'rate_limited' }, 429);
    const b = await body();
    const email = cleanEmail(b?.email);
    if (!EMAIL_RE.test(email) || email.length > 160) return json({ error: 'bad_email' }, 400);
    if (!validPassword(b?.password)) return json({ error: 'short_password' }, 400);
    const taken = await db.prepare('SELECT id FROM exam_accounts WHERE email_lc = ?').bind(email).first();
    if (taken) return json({ error: 'email_taken' }, 409);
    const id = crypto.randomUUID();
    try {
      await db.prepare("INSERT INTO exam_accounts (id, email, email_lc, pw, role, created) VALUES (?, ?, ?, ?, 'student', ?)")
        .bind(id, email, email, await hashPassword(b!.password as string), now).run();
    } catch { return json({ error: 'email_taken' }, 409); }
    const token = await sessionToken(db, id, now);
    return json({ ok: true, token, account: { email, role: 'student' } });
  }

  // POST /api/exam/login {email, password}
  if (path === '/login' && request.method === 'POST') {
    if (await rateLimited(db, request, 'exam_login', 20, 600_000, now)) return json({ error: 'rate_limited' }, 429);
    const b = await body();
    const email = cleanEmail(b?.email);
    const row = email ? await db.prepare('SELECT id, email, pw, role FROM exam_accounts WHERE email_lc = ?').bind(email).first<{ id: string; email: string; pw: string; role: Role }>() : null;
    if (!row || !validPassword(b?.password) || !(await checkPassword(b!.password as string, row.pw))) return json({ error: 'bad_login' }, 401);
    const token = await sessionToken(db, row.id, now);
    return json({ ok: true, token, account: { email: row.email, role: row.role } });
  }

  // POST /api/exam/logout
  if (path === '/logout' && request.method === 'POST') {
    const header = request.headers.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (token.startsWith(SESSION_PREFIX)) await db.prepare('DELETE FROM exam_sessions WHERE h = ?').bind(await sha256(token)).run();
    return json({ ok: true });
  }

  const me = await currentAccount(request, db, now);

  // GET /api/exam/me
  if (path === '/me' && request.method === 'GET') {
    return me ? json({ account: { email: me.email, role: me.role } }) : json({ error: 'signed_out' }, 401);
  }

  // GET /api/exam/quizzes: a student sees open quizzes (title and length only); a doctor sees their own.
  if (path === '/quizzes' && request.method === 'GET') {
    if (!me) return json({ error: 'signed_out' }, 401);
    if (me.role === 'doctor') {
      const rows = await db.prepare('SELECT id, title, rounds, open, created, questions, seconds, status FROM quizzes WHERE doctor_id = ? ORDER BY created DESC').bind(me.id).all<{ id: string; title: string; rounds: number; open: number; created: number; questions: string }>();
      const out = [];
      for (const r of rows.results) {
        const stats = await db.prepare('SELECT COUNT(*) AS n, MAX(score) AS best, AVG(score) AS avg FROM quiz_attempts WHERE quiz_id = ? AND round = ? AND submitted IS NOT NULL').bind(r.id, r.rounds).first<{ n: number; best: number | null; avg: number | null }>();
        out.push({ ...quizRow(r), seconds: (r as { seconds?: number }).seconds ?? 900, attempts: stats?.n ?? 0, best: stats?.best ?? null, average: stats?.avg ?? null });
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
    const quiz = await db.prepare('SELECT id, doctor_id, title, pw, questions, rounds, open, created, seconds, status FROM quizzes WHERE id = ?')
      .bind(quizId).first<{ id: string; doctor_id: string; title: string; pw: string; questions: string; rounds: number; open: number; created: number; seconds: number; status: string }>();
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
      const rows = await db.prepare('SELECT a.id, a.round, a.started, a.submitted, a.score, a.total, a.events, a.late, ac.email FROM quiz_attempts a JOIN exam_accounts ac ON ac.id = a.account_id WHERE a.quiz_id = ? AND a.submitted IS NOT NULL ORDER BY a.submitted DESC')
        .bind(quiz.id).all<{ id: string; round: number; started: number; submitted: number; score: number; total: number; events: string | null; late: number | null; email: string }>();
      return json({
        quiz: { id: quiz.id, title: quiz.title, count: (JSON.parse(quiz.questions) as Question[]).length, round: quiz.rounds, open: !!quiz.open, seconds: quiz.seconds ?? 900 },
        results: rows.results.map((r) => {
          const ev = r.events ? (JSON.parse(r.events) as { tab?: number; fullscreen?: number }) : {};
          return { email: r.email, score: r.score, total: r.total, submitted: r.submitted, round: r.round, tabSwitches: ev.tab ?? 0, fullscreenExits: ev.fullscreen ?? 0, late: !!r.late };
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
      if (typeof b?.password !== 'string' || !(await checkPassword(b.password, quiz.pw))) return json({ error: 'bad_quiz_password' }, 403);
      const existing = await db.prepare('SELECT id, submitted, score, total FROM quiz_attempts WHERE quiz_id = ? AND round = ? AND account_id = ?')
        .bind(quiz.id, quiz.rounds, me.id).first<{ id: string; submitted: number | null; score: number | null; total: number }>();
      if (existing?.submitted) return json({ error: 'already_taken', score: existing.score, total: existing.total }, 409);
      const id = existing?.id ?? crypto.randomUUID();
      if (!existing) {
        await db.prepare('INSERT INTO quiz_attempts (id, quiz_id, round, account_id, started, total) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(id, quiz.id, quiz.rounds, me.id, now, (JSON.parse(quiz.questions) as Question[]).length).run();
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
    return json({ ok: true, score, total: questions.length });
  }

  return json({ error: 'not_found' }, 404);
}

// GET /api/admin/accounts (owner): every registered email with its role, for promoting a doctor.
export async function listExamAccounts(db: D1Database): Promise<{ email: string; role: Role; created: number; quizzes: number }[]> {
  await ensureExamSchema(db);
  const rows = await db.prepare('SELECT a.email AS email, a.role AS role, a.created AS created, (SELECT COUNT(*) FROM quizzes q WHERE q.doctor_id = a.id) AS quizzes FROM exam_accounts a ORDER BY a.created DESC LIMIT 500')
    .all<{ email: string; role: Role; created: number; quizzes: number }>();
  return rows.results;
}

// POST /api/admin/role {email, role}: the only way a doctor exists.
export async function setExamRole(db: D1Database, email: string, role: Role): Promise<boolean> {
  await ensureExamSchema(db);
  const row = await db.prepare('SELECT id FROM exam_accounts WHERE email_lc = ?').bind(email.trim().toLowerCase()).first<{ id: string }>();
  if (!row) return false;
  await db.prepare('UPDATE exam_accounts SET role = ? WHERE id = ?').bind(role, row.id).run();
  return true;
}
