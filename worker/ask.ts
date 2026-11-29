import type { D1Database, Env } from './types';

// "What is this?" study helper. The student can only pick a slide and one of three fixed buttons, so the model is never
// given free text from the client. The model sees ONLY that slide's sourced note (read from the static notes file) and is
// told to rewrite it simply. Slides with no note never reach the model. Daily caps keep it inside the Workers AI free
// allowance (10,000 neurons/day): about 150 answers a day for everyone and 10 a day per visitor.
export const MODEL = '@cf/meta/llama-3.1-8b-instruct-fp8-fast';
export const GLOBAL_DAILY_CAP = 150;
export const VISITOR_DAILY_CAP = 10;
const MAX_TOKENS = 400;
// Temporary comparison of models for Arabic quality. Only these fixed ids, only through the capped lab counter, never free text.
export const LAB_MODELS: Record<string, string> = {
  'gemma3-12b': '@cf/google/gemma-3-12b-it',
  'gemma4-26b': '@cf/google/gemma-4-26b-a4b-it',
  'qwen3-30b': '@cf/qwen/qwen3-30b-a3b-fp8',
  'llama33-70b': '@cf/meta/llama-3.3-70b-instruct-fp8-fast',
  'mistral-small': '@cf/mistralai/mistral-small-3.1-24b-instruct',
};
export const LAB_DAILY_CAP = 60;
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
async function take(db: D1Database, day: string, key: string, cap: number): Promise<boolean> {
  const r = await db.prepare('INSERT INTO ai_usage (day, k, n) VALUES (?, ?, 1) ON CONFLICT(day, k) DO UPDATE SET n = n + 1 WHERE n < ?').bind(day, key, cap).run();
  return (r.meta?.changes ?? 0) > 0;
}
async function giveBack(db: D1Database, day: string, key: string) {
  await db.prepare('UPDATE ai_usage SET n = n - 1 WHERE day = ? AND k = ? AND n > 0').bind(day, key).run();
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
  let body: { slide?: unknown; action?: unknown; lang?: unknown; lab?: unknown };
  try { body = await request.json(); } catch { return json({ error: 'bad_request' }, 400); }
  const slide = typeof body.slide === 'string' ? body.slide : '';
  const action = body.action as Action;
  const lang: 'en' | 'ar' = body.lang === 'en' ? 'en' : 'ar';
  if (!/^[a-z0-9][a-z0-9-]{0,120}$/.test(slide) || !ACTIONS.includes(action)) return json({ error: 'bad_request' }, 400);
  if (!env.AI || !env.DB) return json({ error: 'unavailable' }, 503);

  const res = await env.ASSETS.fetch(new Request(new URL(`/notes/${slide}.json`, request.url)));
  if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return json({ ok: true, noNote: true });
  const note = (await res.json()) as Note;
  if (!note.source) return json({ ok: true, noNote: true });

  const db = env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS ai_usage (day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, k))').run();
  const day = new Date(now).toISOString().slice(0, 10); // Workers AI free neurons reset at 00:00 UTC
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown';
  const visitor = `v:${await sha(`${ip}|${request.headers.get('user-agent') ?? ''}`)}`;
  const labId = typeof body.lab === 'string' && Object.hasOwn(LAB_MODELS, body.lab) ? body.lab : '';
  if (labId) { if (!(await take(db, day, 'lab', LAB_DAILY_CAP))) return json({ ok: false, limit: 'global' }); }
  else {
    if (!(await take(db, day, visitor, VISITOR_DAILY_CAP))) return json({ ok: false, limit: 'visitor' });
    if (!(await take(db, day, '*', GLOBAL_DAILY_CAP))) { await giveBack(db, day, visitor); return json({ ok: false, limit: 'global' }); }
  }

  try {
    const { system, user } = buildPrompt(note, action, lang);
    const out = await env.AI.run(labId ? LAB_MODELS[labId] : MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: MAX_TOKENS });
    const raw = typeof out?.response === 'string' ? out.response : (out as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? '';
    const text = String(raw).replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!text) throw new Error('empty');
    return json({ ok: true, answer: text.slice(0, 1500), source: note.source });
  } catch {
    // The model did not answer: give both uses back so a failure does not eat the student's allowance.
    if (labId) await giveBack(db, day, 'lab'); else { await giveBack(db, day, visitor); await giveBack(db, day, '*'); }
    return json({ ok: false, limit: 'error' });
  }
}
