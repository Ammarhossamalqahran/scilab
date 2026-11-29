import { specimens, type DepartmentId } from '../data/scientificData';

// Turns pasted lecture notes into a list of matching slides and a day-by-day plan.
// Everything runs in the browser on the text the student pastes. Nothing is sent anywhere or stored.
// Matching is by name only: a slide counts as mentioned when its title (or a rare word from it) appears in the notes.

const STOP = new Set(['stool', 'caninum', 'section', 'section', 'stain', 'stained', 'smear', 'human', 'cells', 'cell', 'tissue', 'light', 'field', 'bright', 'dark', 'phase', 'contrast', 'microscopy', 'magnification', 'sample', 'slide', 'whole', 'mount', 'live', 'dead', 'from', 'with', 'under', 'showing', 'type', 'early', 'stage', 'larva', 'larvae', 'adult', 'female', 'male', 'blood', 'young', 'dog', 'cat', 'native', 'normal', 'common', 'young', 'view', 'cross', 'longitudinal', 'transverse']);

export function norm(s: string): string {
  return s.toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();
}

type Key = { id: string; phrases: string[]; words: string[] };
let keys: Key[] | null = null;
function build(): Key[] {
  const rows = specimens.map((s) => {
    const parts = [s.title.en, s.title.ar].flatMap((t) => t.split(/[·,|/()]/)).map(norm).filter((p) => p.length >= 5);
    const wordsOf = (t: string) => norm(t).split(' ').filter((w) => w.length >= 5 && !STOP.has(w));
    return { id: s.id, parts, words: [...new Set([...wordsOf(s.title.en), ...wordsOf(s.title.ar)])] };
  });
  const freq: Record<string, number> = {};
  for (const r of rows) for (const w of r.words) freq[w] = (freq[w] ?? 0) + 1;
  return rows.map((r) => ({ id: r.id, phrases: r.parts, words: r.words.filter((w) => freq[w] <= 6) }));
}

export type Match = { id: string; score: number; why: string };

export function matchNotes(text: string): Match[] {
  keys ??= build();
  const hay = ' ' + norm(text) + ' ';
  const tokens = new Set(hay.trim().split(' '));
  const out: Match[] = [];
  for (const k of keys) {
    const phrase = k.phrases.find((p) => hay.includes(' ' + p + ' '));
    if (phrase) { out.push({ id: k.id, score: 3, why: phrase }); continue; }
    const word = k.words.find((w) => tokens.has(w));
    if (word) out.push({ id: k.id, score: 1, why: word });
  }
  return out.sort((a, b) => b.score - a.score);
}

export type Day = { day: number; ids: string[] };

// Spreads the matched slides evenly over the days, keeping slides of the same subject together.
export function buildPlan(ids: string[], days: number): Day[] {
  const dep = (id: string): DepartmentId => specimens.find((s) => s.id === id)!.department;
  const sorted = [...ids].sort((a, b) => dep(a).localeCompare(dep(b)));
  const per = Math.max(1, Math.ceil(sorted.length / days));
  const plan: Day[] = [];
  for (let d = 0; d < days; d++) {
    const chunk = sorted.slice(d * per, (d + 1) * per);
    if (chunk.length) plan.push({ day: d + 1, ids: chunk });
  }
  return plan;
}
