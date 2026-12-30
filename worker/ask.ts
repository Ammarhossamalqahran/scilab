import type { D1Database, Env } from './types';
import { noteAsk } from './achievements';
import { sessionPlayer } from './session';

// "What is this?" study helper. The student can only pick a slide and one of three fixed buttons, so the model is never
// given free text from the client. The model sees ONLY that slide's sourced note (read from the static notes file) and is
// told to rewrite it simply. Slides with no note never reach the model. Daily caps keep it inside the Workers AI free
// allowance (10,000 neurons/day): about 150 answers a day for everyone and 10 a day per visitor.
export const MODEL = '@cf/mistralai/mistral-small-3.1-24b-instruct'; // chosen from a live Arabic comparison (see PR history)
export const GLOBAL_DAILY_CAP = 150;
export const VISITOR_DAILY_CAP = 10;
const MAX_TOKENS = 400;
const ACTIONS = ['what', 'tell', 'simple'] as const;
type Action = (typeof ACTIONS)[number];

type Bi = { en: string; ar: string };
type Note = { title?: Bi; recognize?: Bi; function?: Bi; clinical?: Bi; compare?: Bi; source: { title: string; url: string } };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function sha(text: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Takes one use from a counter. Returns false (and changes nothing) when the cap is already reached.
export async function take(db: D1Database, day: string, key: string, cap: number): Promise<boolean> {
  const r = await db.prepare('INSERT INTO ai_usage (day, k, n) VALUES (?, ?, 1) ON CONFLICT(day, k) DO UPDATE SET n = n + 1 WHERE n < ?').bind(day, key, cap).run();
  return (r.meta?.changes ?? 0) > 0;
}
export async function giveBack(db: D1Database, day: string, key: string) {
  await db.prepare('UPDATE ai_usage SET n = n - 1 WHERE day = ? AND k = ? AND n > 0').bind(day, key).run();
}

// Letters allowed per language. Anything else (Chinese, Cyrillic, Hebrew...) fails the check.
export function answerLooksOk(text: string, lang: 'en' | 'ar'): boolean {
  if (/[^\u0000-\u024F\u0600-\u06FF\u0750-\u077F\u2000-\u206F\u2190-\u21FF\u00B0-\u00BF\u2212\u00D7\u03BC\u0391-\u03C9\uFE70-\uFEFF]/u.test(text)) return false;
  const ar = (text.match(/[\u0600-\u06FF]/g) ?? []).length, lat = (text.match(/[A-Za-z]/g) ?? []).length;
  if (lang === 'ar') return ar >= 20 && ar >= lat * 0.8; // Arabic letters must dominate (English scientific terms are fine)
  return ar === 0 && lat >= 20;
}
export function writtenNote(note: Note, action: Action, lang: 'en' | 'ar'): string {
  const l = lang;
  const parts = action === 'tell' ? [note.recognize, note.compare] : action === 'simple' ? [note.recognize] : [note.recognize, note.function];
  const t = parts.map((b) => (b ? b[l] : '')).filter(Boolean).join(' ');
  return t || (note.recognize ? note.recognize[l] : '');
}

export function buildPrompt(note: Note, action: Action, lang: 'en' | 'ar'): { system: string; user: string } {
  // The model reads the English text (the verbatim sourced sentences) and answers in the student's language.
  const pick = (b?: Bi) => (b ? b.en : '');
  const arText = lang === 'ar' ? [note.recognize?.ar, note.function?.ar, note.clinical?.ar, note.compare?.ar].filter(Boolean).join('\n') : '';
  const noteText = [
    note.title ? `Slide: ${note.title.en}` : '',
    note.recognize ? `How to recognise it: ${pick(note.recognize)}` : '',
    note.function ? `Function: ${pick(note.function)}` : '',
    note.clinical ? `Clinical point: ${pick(note.clinical)}` : '',
    note.compare ? `Comparison: ${pick(note.compare)}` : '',
  ].filter(Boolean).join('\n');
  const language = lang === 'ar' ? 'simple Egyptian Arabic (colloquial), keeping scientific terms in English' : 'simple English';
  const task = action === 'what' ? 'Explain what this slide shows.' : action === 'tell' ? 'Explain how a student can tell this apart from other slides, using only the features in the note.' : 'Explain the note in a simpler, friendlier way for a first-year student.';
  const system = `You are a study helper for university science and medical students. Use ONLY the NOTE below. Do not add any fact that is not in the NOTE. If the NOTE does not contain the answer, say that the note does not cover it. This is a study aid, not a diagnosis. Answer in ${language}, in at most 5 short sentences, plain text, no lists.`;
  const style = lang === 'ar' ? `\n\nSTYLE EXAMPLE (style only, not content): "الخلية دي صغيرة وليها نواة في النص، وشكلها مدوّر. لو شفتي الصفة دي في الشريحة يبقى غالبًا هي دي." Write short sentences like this, in Egyptian colloquial Arabic written in Arabic letters (never in Latin letters). Keep scientific terms in English.` : '';
  const ref = arText ? `\n\nARABIC TRANSLATION OF THE NOTE (reference for wording only):\n${arText}` : '';
  const user = `NOTE:\n${noteText}${ref}\n\nTASK: ${task}${style}`;
  return { system, user };
}

export async function handleAsk(request: Request, env: Env, now = Date.now()): Promise<Response> {
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  let body: { slide?: unknown; action?: unknown; lang?: unknown; player?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const slide = typeof body.slide === 'string' ? body.slide : '';
  const action = body.action as Action;
  const lang: 'en' | 'ar' = body.lang === 'en' ? 'en' : 'ar';
  if (!/^[a-z0-9][a-z0-9-]{0,120}$/.test(slide) || !ACTIONS.includes(action)) return json({ error: 'bad_request' }, 400);
  if (!env.AI || !env.DB) return json({ error: 'unavailable' }, 503);
  // A question only earns a badge when the caller proves the account: the assistant itself is keyed to an
  // address, so the player is optional and is ignored unless the session resolves to it.
  const askedBy = typeof body.player === 'string' && /^[0-9a-f-]{36}$/.test(body.player) ? body.player : '';
  if (askedBy) {
    const holder = await sessionPlayer(request, env.DB, now).catch(() => null);
    if (holder === askedBy) await noteAsk(env.DB, askedBy, now).catch(() => undefined);
  }

  const res = await env.ASSETS.fetch(new Request(new URL(`/notes/${slide}.json`, request.url)));
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return json({ ok: true, noNote: true });
  const note = (await res.json()) as Note;
  if (!note.source) return json({ ok: true, noNote: true });

  const db = env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS ai_usage (day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, k))').run();
  const day = new Date(now).toISOString().slice(0, 10); // Workers AI free neurons reset at 00:00 UTC
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const visitor = `v:${await sha(`${ip}|${request.headers.get('user-agent') ?? ''}`)}`;
  if (!(await take(db, day, visitor, VISITOR_DAILY_CAP))) return json({ ok: false, limit: 'visitor' });
  if (!(await take(db, day, '*', GLOBAL_DAILY_CAP))) { await giveBack(db, day, visitor); return json({ ok: false, limit: 'global' }); }

  try {
    const { system, user } = buildPrompt(note, action, lang);
    const out = await env.AI.run(MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: MAX_TOKENS });
    const raw = typeof out?.response === 'string' ? out.response : (out as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? '';
    const text = String(raw).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!text) throw new Error('empty');
    // Quality check: wrong script, mostly Latin letters in Arabic mode, or foreign characters mean the model went off the rails.
    // Then the student gets the human-written note (no model text) and is told so.
    if (!answerLooksOk(text, lang)) return json({ ok: true, fallback: true, answer: writtenNote(note, action, lang), source: note.source });
    return json({ ok: true, answer: text.slice(0, 1500), source: note.source });
  } catch {
    // The model did not answer: give both uses back so a failure does not eat the student's allowance.
    await giveBack(db, day, visitor); await giveBack(db, day, '*');
    return json({ ok: false, limit: 'error' });
  }
}
