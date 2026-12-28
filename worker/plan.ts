import type { D1Database, Env } from './types';
import { requireSession } from './session';
import { giveBack, take } from './ask';

// The AI study plan. A student's own wrong answers become a seven-day plan: which slides on which day, and
// one short Arabic line per day on why those. The model only ever sees the slides the student actually got
// wrong (capped), and only the site's own note text for them, never the whole atlas.
//
// Two guards keep one student from eating the shared Workers AI allowance (10,000 neurons/day for the whole
// account): at most MAX_SLIDES slides are sent per request, and generations are counted per student per day
// and across the account per day. If the model errors, answers something unusable, or the allowance is gone,
// the student still gets a plan: the deterministic one below, labelled as the quick plan.
export const PLAN_MODEL = '@cf/qwen/qwen3-30b-a3b-fp8';
const MAX_SLIDES = 24;
const DAYS = 7;
const MAX_PER_DAY = 6;
const MAX_TOKENS = 900;
const PER_STUDENT_DAILY = 3;
const GLOBAL_DAILY = 120;

type IndexEntry = { ar: string; en: string; noteAr: string };
type Weak = { id: string; ar: string; en: string; note: string; wrong: number };
export type PlanDay = { day: number; ids: string[]; whyAr: string };
export type Plan = { days: PlanDay[]; source: 'ai' | 'rules'; model: string | null; created: number };

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

let ready: Promise<void> | null = null;
function ensurePlanSchema(db: D1Database): Promise<void> {
  ready ??= db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS study_plans (player TEXT PRIMARY KEY, plan TEXT NOT NULL, created INTEGER NOT NULL, source TEXT NOT NULL)'),
    db.prepare('CREATE TABLE IF NOT EXISTS ai_usage (day TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, k))'),
  ]).then(() => undefined).catch((e) => { ready = null; throw e; });
  return ready;
}

// The quick plan: the slides the student got wrong most, spread over the days. No model, no allowance, always
// available. This is what a student sees when the AI path cannot run.
export function rulesPlan(weak: Weak[], days = DAYS): PlanDay[] {
  const ordered = [...weak].sort((a, b) => b.wrong - a.wrong || a.id.localeCompare(b.id));
  const out: PlanDay[] = [];
  let at = 0;
  for (let d = 1; d <= days && at < ordered.length; d++) {
    const take = Math.min(MAX_PER_DAY, Math.ceil((ordered.length - at) / (days - d + 1)));
    const slice = ordered.slice(at, at + Math.max(1, take));
    at += slice.length;
    out.push({ day: d, ids: slice.map((s) => s.id), whyAr: d === 1 ? 'أضعف الشرائح عندك، نبدأ بيها' : 'نكمل الشرائح اللي غلطت فيها' });
  }
  return out;
}

// Keeps only slides the student actually got wrong, worst first, and never more than MAX_SLIDES.
async function weakSlides(db: D1Database, player: string, index: Record<string, IndexEntry>): Promise<Weak[]> {
  const row = await db.prepare('SELECT data FROM player_progress WHERE player = ?').bind(player).first<{ data: string }>();
  let stored: Record<string, { right?: number; wrong?: number }> = {};
  try { stored = JSON.parse(row?.data ?? '{}') as typeof stored; } catch { stored = {}; }
  const weak: Weak[] = [];
  for (const [id, e] of Object.entries(stored)) {
    const wrong = Number(e?.wrong ?? 0);
    const meta = index[id];
    if (!Number.isFinite(wrong) || wrong <= 0 || !meta) continue;
    weak.push({ id, ar: meta.ar, en: meta.en, note: meta.noteAr, wrong });
  }
  weak.sort((a, b) => b.wrong - a.wrong || a.id.localeCompare(b.id));
  return weak.slice(0, MAX_SLIDES);
}

async function planIndex(env: Env, origin: string): Promise<Record<string, IndexEntry>> {
  const res = await env.ASSETS.fetch(new Request(new URL('/api/plan-index.json', origin).toString()));
  if (!res.ok) return {};
  try { return JSON.parse(await res.text()) as Record<string, IndexEntry>; } catch { return {}; }
}

const arabicLetters = (s: string) => (s.match(/[\u0600-\u06FF]/g) ?? []).length;
const latinLetters = (s: string) => (s.match(/[A-Za-z]/g) ?? []).length;

export function planLooksOk(plan: unknown, allowed: Set<string>, days = DAYS): plan is { days: PlanDay[] } {
  const d = (plan as { days?: unknown })?.days;
  if (!Array.isArray(d) || d.length !== days) return false;
  const seen = new Set<string>();
  for (const [i, day] of d.entries()) {
    const ids = (day as { ids?: unknown })?.ids;
    const why = (day as { whyAr?: unknown })?.whyAr;
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > MAX_PER_DAY) return false;
    if (typeof why !== 'string') return false;
    // The line has to be Arabic, not English with a word of Arabic in it, and short.
    if (arabicLetters(why) < 8 || arabicLetters(why) < latinLetters(why) || why.length > 160) return false;
    for (const id of ids) {
      if (typeof id !== 'string' || !allowed.has(id) || seen.has(id)) return false;
      seen.add(id);
    }
    if ((day as { day?: unknown })?.day !== i + 1) return false;
  }
  return seen.size > 0;
}

function prompt(weak: Weak[]): { system: string; user: string } {
  const system = [
    'أنت تخطّط مراجعة لطالب في كلية العلوم. عندك قائمة شرائح مجهرية غلط فيها الطالب، ومعاها ملاحظة قصيرة لكل شريحة.',
    `رتّبها على ${DAYS} أيام: كل يوم من 1 لـ ${MAX_PER_DAY} شرائح، والأضعف والأكثر غلطاً يتقدّم.`,
    'اكتب لكل يوم سطراً واحداً قصيراً بالعربية المصرية البسيطة يشرح ليه الشرائح دي في اليوم ده، من غير كلام تحفيزي ومن غير مقدمات.',
    'استخدم معرّفات الشرائح زي ما هي بالحرف. ما تخترعش شرائح مش في القائمة.',
    'ردّك JSON فقط بالشكل ده: {"days":[{"day":1,"ids":["معرّف","معرّف"],"whyAr":"سطر"}]}',
  ].join('\n');
  const user = weak.map((s) => `- id: ${s.id} | ${s.ar} | غلط ${s.wrong} مرة | ${s.note}`).join('\n');
  return { system, user };
}

export async function handlePlan(request: Request, env: Env, url: URL, origin: string, now = Date.now()): Promise<Response> {
  if (url.pathname !== '/api/plan') return json({ error: 'not_found' }, 404);
  if (request.method !== 'GET' && request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
  if (!env.DB) return json({ error: 'no_db' }, 503);
  const db = env.DB;
  await ensurePlanSchema(db);

  const auth = await requireSession(request, db, undefined, now);
  if ('response' in auth) return auth.response;
  const player = auth.player;

  if (request.method === 'GET') {
    const row = await db.prepare('SELECT plan, created, source FROM study_plans WHERE player = ?').bind(player).first<{ plan: string; created: number; source: string }>();
    if (!row) return json({ plan: null });
    try { return json({ plan: JSON.parse(row.plan), created: row.created, source: row.source }); } catch { return json({ plan: null }); }
  }

  const body = (await request.json().catch(() => null)) as { fresh?: unknown } | null;
  const fresh = body?.fresh === true;
  const existing = await db.prepare('SELECT plan, created, source FROM study_plans WHERE player = ?').bind(player).first<{ plan: string; created: number; source: string }>();
  // A saved plan is returned as-is unless the student asks for a new one: a refresh must never cost a generation.
  if (existing && !fresh) {
    try { return json({ plan: JSON.parse(existing.plan), created: existing.created, source: existing.source, saved: true }); } catch { /* rebuild below */ }
  }

  const index = await planIndex(env, origin);
  const weak = await weakSlides(db, player, index);
  if (weak.length === 0) return json({ plan: null, reason: 'no_weak_slides' });

  const save = async (plan: Plan) => {
    await db.prepare('INSERT INTO study_plans (player, plan, created, source) VALUES (?, ?, ?, ?) ON CONFLICT(player) DO UPDATE SET plan = excluded.plan, created = excluded.created, source = excluded.source')
      .bind(player, JSON.stringify(plan.days), plan.created, plan.source).run();
    return json({ plan: plan.days, created: plan.created, source: plan.source });
  };

  const day = new Date(now).toISOString().slice(0, 10);
  const allowed = new Set(weak.map((s) => s.id));
  // Allowance: per student, then the account. Either being used up lands the student on the quick plan.
  if (env.AI && (await take(db, day, `plan:${player}`, PER_STUDENT_DAILY)) && (await take(db, day, 'plan:*', GLOBAL_DAILY))) {
    try {
      const { system, user } = prompt(weak);
      const out = await env.AI.run(PLAN_MODEL, { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: MAX_TOKENS });
      const raw = typeof out?.response === 'string' ? out.response : '';
      const text = raw.replace(/<think>[\s\S]*?<\/think>/g, '').trim();
      const start = text.indexOf('{'); const end = text.lastIndexOf('}');
      const parsed = start >= 0 && end > start ? JSON.parse(text.slice(start, end + 1)) : null;
      if (parsed && planLooksOk(parsed, allowed)) {
        const days: PlanDay[] = parsed.days.map((d, i) => ({ day: i + 1, ids: d.ids, whyAr: d.whyAr.trim() }));
        return await save({ days, source: 'ai', model: PLAN_MODEL, created: now });
      }
      await giveBack(db, day, `plan:${player}`); await giveBack(db, day, 'plan:*');
    } catch {
      // The model did not answer: give the uses back and fall through to the quick plan.
      await giveBack(db, day, `plan:${player}`); await giveBack(db, day, 'plan:*');
    }
  }

  return await save({ days: rulesPlan(weak), source: 'rules', model: null, created: now });
}
