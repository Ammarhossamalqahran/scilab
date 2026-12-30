import { sessionPlayer } from './session';
import type { D1Database, Env } from './types';
import { ipHash } from './leaderboard';
import { noteRound } from './achievements';

// The Challenge game: a round of ten identification questions against a clock, served by the Worker.
//
// The client never receives an answer. A round hands out the ten questions with four options each and
// nothing else; the right option stays in this file's data, on the server. The bank itself is built at
// build time (scripts/gen-challenge-bank.mjs) and stored as an asset under /api/, which the Worker reads
// and the public cannot fetch: every /api/* request comes here first, and no route serves a .json asset.
//
// Timing is the server's, not the client's: the moment a question is served is written to D1 when the
// round is created and again on every accepted answer, and points are worked out from that stamp. So a
// client cannot claim it was faster than it was, and an answer that arrives after the limit is a
// timeout no matter what the app says.
const QUESTIONS = 10; // a round is ten questions
const SECONDS = 15; // and each one has fifteen seconds
const GRACE_MS = 2000; // allowance for a slow request, not for thinking
const ROUND_TTL_MS = 30 * 60_000; // an abandoned round stops being answerable after half an hour
const SLIDES_PER_ROUND = 6; // six slides and four plates: photos and drawings in the same round
const POINTS_PER_CORRECT = 100;
const SPEED_BONUS_MAX = 50; // +50 inside five seconds, +25 inside ten, nothing after that
const STREAK_STEP = 25; // each answer after the first in a row adds 25 ...
const STREAK_CAP = 4; // ... up to four steps (so +100 from the fifth in a row on)
const STARTS_PER_10_MIN = 60; // mobile networks put many students behind one address
const MAX_BODY = 4096;

type BankQuestion = {
  id: string;
  type: 'slide' | 'plate';
  section: string;
  prompt?: string;
  image?: string;
  imageAlias?: string;
  plate?: string;
  plateAr?: string;
  pin?: number;
  pinX?: number;
  pinY?: number;
  options: string[];
  answer: number;
};
type Bank = { v: number; counts: { total: number; slide: number; plate: number }; bySection: Record<string, number>; questions: BankQuestion[] };

type Answer = { q: string; c: number | null; ok: boolean; p: number; ms: number; to: boolean };
type Pair = { s: string; b: string }; // served id -> bank id
type Round = { id: string; created: number; expires: number; qids: string[]; served: number; answers: Answer[]; score: number; streak: number; best: number; finished: number | null };
// What the round hands out and what it accepts back: the served ids in order, and the two directions of
// the pairing. A round stored before this change holds plain bank ids, which map to themselves, so a
// round already in flight when the worker updates still answers correctly.
type RoundIds = { served: string[]; toBank: Map<string, string>; toServed: Map<string, string> };
function roundIds(qids: (string | Pair)[]): RoundIds {
  const served: string[] = [];
  const toBank = new Map<string, string>();
  const toServed = new Map<string, string>();
  for (const q of qids) {
    const s = typeof q === 'string' ? q : q.s;
    const b = typeof q === 'string' ? q : q.b;
    served.push(s); toBank.set(s, b); toServed.set(b, s);
  }
  return { served, toBank, toServed };
}

const cors = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors } });
const fail = (what: string, status: number, extra: Record<string, unknown> = {}) => json({ error: what, ...extra }, status);

// The bank and the alias table are read once per isolate: they never change between deploys.
let bankCache: Bank | null = null;
let aliasCache: Map<string, string> | null = null;
async function loadBank(env: Env, origin: string): Promise<Bank | null> {
  if (bankCache) return bankCache;
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/api/challenge-bank.json', origin).toString()));
    if (!res.ok) return null;
    const bank = JSON.parse(await res.text()) as Bank;
    const alias = new Map<string, string>();
    for (const q of bank.questions) if (q.imageAlias && q.image) alias.set(q.imageAlias, q.image);
    bankCache = bank;
    aliasCache = alias;
    return bank;
  } catch { return null; }
}

// The drawings are big strings (~10 KB each). One round needs at most four of them, and the same plates
// come back across rounds, so they are kept per isolate rather than re-read every time.
const plateCache = new Map<string, { svg: string; ar: string }>();
async function loadPlate(env: Env, origin: string, id: string, fallbackAr: string): Promise<{ svg: string; ar: string }> {
  const hit = plateCache.get(id);
  if (hit) return hit;
  let plate = { svg: '', ar: fallbackAr };
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(`/api/schemas/${id}.json`, origin).toString()));
    if (res.ok) {
      const body = JSON.parse(await res.text()) as { svg?: string; shortAr?: string; ar?: string };
      const ar = body.shortAr ?? body.ar ?? fallbackAr;
      plate = { svg: typeof body.svg === 'string' ? sanitiseSvg(body.svg, ar) : '', ar };
    }
  } catch { /* an unreadable plate still leaves a question the app can show by name */ }
  if (plateCache.size > 60) plateCache.clear();
  plateCache.set(id, plate);
  return plate;
}

let ready: Promise<void> | null = null;
function ensureChallengeSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    // One at a time: the index needs the table to exist already, and a batch would prepare them all
    // before running any. This runs once per isolate, not once per request.
    await db.prepare('CREATE TABLE IF NOT EXISTS challenge_rounds (id TEXT PRIMARY KEY, created INTEGER NOT NULL, expires INTEGER NOT NULL, ip TEXT NOT NULL, qids TEXT NOT NULL, served INTEGER NOT NULL, answers TEXT NOT NULL DEFAULT \'[]\', score INTEGER NOT NULL DEFAULT 0, streak INTEGER NOT NULL DEFAULT 0, best INTEGER NOT NULL DEFAULT 0, finished INTEGER)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS challenge_rounds_created ON challenge_rounds (created)').run();
    await db.prepare('CREATE TABLE IF NOT EXISTS challenge_rl (kind TEXT NOT NULL, ip TEXT NOT NULL, at INTEGER NOT NULL)').run();
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const randomId = (): string => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `r-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
};
// The id a question is served under. The bank's own ids spell the answer out — a plate id is the schema
// slug plus the pinned structure ("p:human-heart:vena-cavae") and a slide id is the specimen slug — so
// the client gets a random token per served question instead, and the round keeps the pairing.
const opaqueId = (): string => {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return `q-${[...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
};
// The drawing carries an aria-label on every structure, one of which names the very structure the pin
// points at, so the answer was readable straight off the served SVG. Every structure label goes; the
// figure keeps one neutral name of its own, so a screen reader still says what the picture is.
export function sanitiseSvg(svg: string, figureAr: string): string {
  const out = svg
    .replace(/\s(?:aria-label|aria-labelledby|aria-describedby|data-[a-z0-9-]+)\s*=\s*"[^"]*"/gi, '')
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<desc>[\s\S]*?<\/desc>/gi, '');
  const label = (figureAr || '').replace(/["<>]/g, '').trim();
  // The drawing's own root may already carry a role; one role only, and it is the one we mean.
  return out.replace(/<svg\b([^>]*)>/i, (_m, attrs: string) => {
    const rest = attrs.replace(/\srole\s*=\s*"[^"]*"/i, '');
    return `<svg${rest} role="img"${label ? ` aria-label="${label}"` : ''}>`;
  });
}
function shuffled<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
// Two steps rather than a sliding scale: a student can tell at a glance why a question paid 100, 125
// or 150, and the app can show the same numbers without reproducing any arithmetic.
const speedBonus = (ms: number): number => (ms <= 5000 ? SPEED_BONUS_MAX : ms <= 10000 ? SPEED_BONUS_MAX / 2 : 0);
const streakBonus = (streak: number): number => STREAK_STEP * Math.min(Math.max(streak - 1, 0), STREAK_CAP);

const rules = {
  questions: QUESTIONS,
  seconds: SECONDS,
  pointsPerCorrect: POINTS_PER_CORRECT,
  speedBonusMax: SPEED_BONUS_MAX,
  streakBonusStep: STREAK_STEP,
  streakBonusMax: STREAK_STEP * STREAK_CAP,
  wrongPenalty: 0,
  // The best a round can actually pay: ten answers inside five seconds, the last nine carrying the
  // full streak bonus. Worked out rather than guessed, so the end screen can show a real ceiling.
  maxScore: QUESTIONS * (POINTS_PER_CORRECT + SPEED_BONUS_MAX) + Array.from({ length: QUESTIONS }, (_, i) => streakBonus(i + 1)).reduce((a, b) => a + b, 0),
};

type Row = { id: string; created: number; expires: number; qids: string; served: number; answers: string; score: number; streak: number; best: number; finished: number | null };
const readRound = (row: Row): Round => ({
  id: row.id, created: row.created, expires: row.expires,
  qids: JSON.parse(row.qids) as string[], served: row.served,
  answers: JSON.parse(row.answers) as Answer[],
  score: row.score, streak: row.streak, best: row.best, finished: row.finished,
});

// What the client is allowed to see of a question: the picture (or the plate and its pin) and the four
// names. Never `answer`, and for a slide never the real /specimens/ path, whose slug spells the name out.
async function publicQuestion(env: Env, origin: string, q: BankQuestion, servedId: string) {
  if (q.type === 'plate') {
    const plate = await loadPlate(env, origin, q.plate ?? '', q.plateAr ?? '');
    return {
      id: servedId, type: 'plate', section: q.section,
      // `id` inside the plate is the served token too: the schema slug named the figure, and the figure
      // is the question, so it stays server-side.
      plate: { id: servedId, ar: plate.ar, pin: q.pin, x: q.pinX, y: q.pinY, svg: plate.svg },
      options: q.options,
    };
  }
  return {
    id: servedId, type: 'slide', section: q.section,
    prompt: q.prompt,
    image: q.imageAlias ? `${origin}/api/challenge/img/${q.imageAlias}.webp` : null,
    options: q.options,
  };
}

async function startRound(request: Request, env: Env, url: URL, db: D1Database, now: number): Promise<Response> {
  const bank = await loadBank(env, url.origin);
  if (!bank) return fail('not_built', 503);
  const body = await request.json().catch(() => null) as { section?: unknown; player?: unknown } | null;
  const section = typeof body?.section === 'string' ? body.section.trim().toLowerCase() : '';
  const starter = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';

  const ip = await ipHash(request);
  const recent = await db.prepare("SELECT COUNT(*) AS n FROM challenge_rl WHERE kind = 'round' AND ip = ? AND at > ?").bind(ip, now - 600_000).first<{ n: number }>();
  if ((recent?.n ?? 0) >= STARTS_PER_10_MIN) return fail('rate_limited', 429);
  await db.prepare("INSERT INTO challenge_rl (kind, ip, at) VALUES ('round', ?, ?)").bind(ip, now).run();

  const pool = section ? bank.questions.filter((q) => q.section === section) : bank.questions;
  if (pool.length === 0) return fail('unknown_section', 400, { sections: Object.keys(bank.bySection).sort() });

  // Six slides and four plates, or as close as the chosen section allows; a short section still fills
  // the round from what it has rather than refusing to start.
  const slides = shuffled(pool.filter((q) => q.type === 'slide'));
  const plates = shuffled(pool.filter((q) => q.type === 'plate'));
  const picked: BankQuestion[] = [
    ...slides.slice(0, Math.min(SLIDES_PER_ROUND, slides.length)),
    ...plates.slice(0, Math.min(QUESTIONS - Math.min(SLIDES_PER_ROUND, slides.length), plates.length)),
  ];
  const used = new Set(picked.map((q) => q.id));
  const rest = shuffled(pool.filter((q) => !used.has(q.id)));
  while (picked.length < Math.min(QUESTIONS, pool.length) && rest.length) picked.push(rest.pop() as BankQuestion);
  const questions = shuffled(picked);

  const id = randomId();
  const expires = now + ROUND_TTL_MS;
  const pairs: Pair[] = questions.map((q) => ({ s: opaqueId(), b: q.id }));
  await db.prepare('INSERT INTO challenge_rounds (id, created, expires, ip, qids, served, answers, score, streak, best, finished) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, NULL)')
    .bind(id, now, expires, ip, JSON.stringify(pairs), now, '[]').run();
  if (starter) {
    const holder = await sessionPlayer(request, db, now).catch(() => null);
    if (holder && holder === starter) await noteRound(db, holder, id, 0, 0, null, now).catch(() => undefined);
  }
  // Abandoned rounds would otherwise pile up in D1 forever; one cheap sweep on a small share of starts.
  if (Math.random() < 0.02) await db.prepare('DELETE FROM challenge_rounds WHERE created < ?').bind(now - 2 * 86400_000).run().catch(() => undefined);

  return json({
    round: id,
    startedAt: now,
    expiresAt: expires,
    servedAt: now,
    rules,
    total: questions.length,
    section: section || null,
    questions: await Promise.all(questions.map((q, i) => publicQuestion(env, url.origin, q, pairs[i].s))),
  });
}

async function submitAnswer(request: Request, env: Env, url: URL, db: D1Database, now: number): Promise<Response> {
  const bank = await loadBank(env, url.origin);
  if (!bank) return fail('not_built', 503);
  const body = await request.json().catch(() => null) as { round?: unknown; q?: unknown; choice?: unknown } | null;
  const roundId = typeof body?.round === 'string' ? body.round : '';
  const qid = typeof body?.q === 'string' ? body.q : '';
  if (!roundId || !qid) return fail('bad_request', 400);

  const row = await db.prepare('SELECT * FROM challenge_rounds WHERE id = ?').bind(roundId).first<Row>();
  if (!row) return fail('no_round', 404);
  if (row.finished) return fail('round_finished', 409);
  if (now > row.expires) return fail('round_expired', 410);
  const round = readRound(row);
  const ids = roundIds(round.qids as unknown as (string | Pair)[]);
  const bankId = ids.toBank.get(qid);
  const question = bankId ? bank.questions.find((q) => q.id === bankId) : undefined;
  if (!question) return fail('no_question', 404);

  // Only the question that is on screen can be answered, so a client cannot answer ahead of the round.
  const index = round.answers.length;
  const expected = ids.served[index];
  if (qid !== expected) return fail('wrong_question', 409, { expected });

  // No choice at all means the clock ran out on the app's side; a choice that is not one of the four
  // options is a broken client, and is refused without using up the question.
  const given = body?.choice;
  const answered = given !== undefined && given !== null;
  if (answered && (!Number.isInteger(given) || (given as number) < 0 || (given as number) >= question.options.length)) {
    return fail('bad_choice', 400, { options: question.options.length });
  }
  const choice = answered ? given as number : null;
  const ms = Math.max(0, now - round.served);
  const timeout = choice === null || ms > SECONDS * 1000 + GRACE_MS;
  const correct = !timeout && choice === question.answer;
  const streak = correct ? round.streak + 1 : 0;
  const points = correct ? POINTS_PER_CORRECT + speedBonus(ms) + streakBonus(streak) : 0;
  const answers: Answer[] = [...round.answers, { q: qid, c: choice, ok: correct, p: points, ms, to: timeout }];
  const score = round.score + points;
  const best = Math.max(round.best, streak);

  await db.prepare('UPDATE challenge_rounds SET answers = ?, served = ?, score = ?, streak = ?, best = ? WHERE id = ?')
    .bind(JSON.stringify(answers), now, score, streak, best, roundId).run();

  return json({
    ok: true,
    correct,
    answer: question.answer, // the question is over, so naming the right option now gives nothing away
    choice,
    timeout,
    points,
    score,
    streak,
    bestStreak: best,
    ms,
    answered: answers.length,
    total: round.qids.length,
  });
}

async function finishRound(request: Request, env: Env, url: URL, db: D1Database, now: number): Promise<Response> {
  const bank = await loadBank(env, url.origin);
  if (!bank) return fail('not_built', 503);
  const body = await request.json().catch(() => null) as { round?: unknown; player?: unknown } | null;
  const roundId = typeof body?.round === 'string' ? body.round : '';
  if (!roundId) return fail('bad_request', 400);
  // A round belongs to an address, not an account, so a badge can only be awarded when the caller says who it
  // is and holds that account's session. No session, no award; the round itself is unaffected.
  const claimed = typeof body?.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';

  const row = await db.prepare('SELECT * FROM challenge_rounds WHERE id = ?').bind(roundId).first<Row>();
  if (!row) return fail('no_round', 404);
  const round = readRound(row);
  if (!row.finished) await db.prepare('UPDATE challenge_rounds SET finished = ? WHERE id = ?').bind(now, roundId).run();
  if (claimed) {
    const holder = await sessionPlayer(request, db, now).catch(() => null);
    if (holder && holder === claimed) await noteRound(db, holder, roundId, round.score, round.best, row.finished ?? now, now).catch(() => undefined);
  }

  const ids = roundIds(round.qids as unknown as (string | Pair)[]);
  const results = round.qids.map((qid, i) => {
    const bankId = ids.toBank.get(ids.served[i]);
    const question = bankId ? bank.questions.find((q) => q.id === bankId) : undefined;
    const a = round.answers[i];
    return {
      id: ids.served[i],
      type: question?.type ?? 'slide',
      section: question?.section ?? '',
      answered: !!a,
      correct: a?.ok ?? false,
      choice: a ? a.c : null,
      answer: question?.answer ?? null,
      points: a?.p ?? 0,
      ms: a?.ms ?? 0,
      timeout: a?.to ?? false,
    };
  });
  const correct = results.filter((r) => r.correct).length;
  return json({
    round: roundId,
    score: round.score,
    correct,
    answered: round.answers.length,
    total: round.qids.length,
    bestStreak: round.best,
    accuracy: round.qids.length ? Math.round((correct / round.qids.length) * 100) : 0,
    maxScore: rules.maxScore,
    finishedAt: row.finished ?? now,
    results,
  });
}

export async function handleChallenge(request: Request, env: Env, url: URL, now = Date.now()): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const path = url.pathname;

  // GET /api/challenge/img/<alias>.webp: the slide's photo under a name that does not spell the answer.
  if (path.startsWith('/api/challenge/img/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return fail('method_not_allowed', 405);
    const bank = await loadBank(env, url.origin);
    if (!bank || !aliasCache) return fail('not_built', 503);
    const alias = path.slice('/api/challenge/img/'.length).replace(/\.webp$/, '');
    const real = aliasCache.get(alias);
    if (!real) return fail('not_found', 404);
    const asset = await env.ASSETS.fetch(new Request(new URL(real, url.origin).toString()));
    if (!asset.ok) return fail('not_found', 404);
    return new Response(asset.body, {
      status: 200,
      headers: {
        'content-type': asset.headers.get('content-type') ?? 'image/webp',
        'cache-control': 'public, max-age=604800, immutable',
        ...cors,
      },
    });
  }

  const db = env.DB;
  if (!db) return fail('no_database', 503);
  await ensureChallengeSchema(db);

  // GET /api/challenge/meta: what the game contains, for the app's own copy. No answers in here.
  if (path === '/api/challenge/meta' && request.method === 'GET') {
    const bank = await loadBank(env, url.origin);
    if (!bank) return fail('not_built', 503);
    return json({ bank: bank.counts, bySection: bank.bySection, rules, sections: Object.keys(bank.bySection).sort() });
  }
  if (path === '/api/challenge/round' && request.method === 'POST') return await startRound(request, env, url, db, now);
  if (path === '/api/challenge/answer' && request.method === 'POST') return await submitAnswer(request, env, url, db, now);
  if (path === '/api/challenge/finish' && request.method === 'POST') return await finishRound(request, env, url, db, now);
  return fail('not_found', 404);
}

export const challengeLimits = { QUESTIONS, SECONDS, MAX_BODY };
