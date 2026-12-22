import { specimens, type DepartmentId } from '../data/scientificData';
import { inSubcategory, subcategoryOptions } from '../data/subcategories';
import { readStored, writeStored } from './sessionStore';

// The syllabus scope: which slides a student's practical actually covers.
// Spot test and the exam hall used to draw from the whole atlas, so a first-year practical could ask
// about a radial scar. The scope narrows the question pool three ways: a whole subject, one of the
// site's units, or an explicit list of slides the student pastes from the course sheet.
// The default stays "everything" until the course and the slide list are confirmed, so nothing about
// today's behaviour changes for a student who does not choose.
export type Scope =
  | { kind: 'all' }
  | { kind: 'unit'; subject: DepartmentId; unit: string }
  | { kind: 'list'; ids: string[]; label: string };

const KEY = 'scilab-syllabus-scope';

export const DEPARTMENTS: { id: DepartmentId; en: string; ar: string }[] = [
  { id: 'histology', en: 'Tissues', ar: 'الأنسجة' },
  { id: 'hematology', en: 'Blood cells', ar: 'خلايا الدم' },
  { id: 'microbiology', en: 'Microorganisms', ar: 'كائنات دقيقة' },
  { id: 'parasitology', en: 'Parasitology', ar: 'طفيليات' },
  { id: 'botany', en: 'Plant slides', ar: 'شرائح نباتية' },
  { id: 'zoology', en: 'Zoology', ar: 'علم الحيوان' },
  { id: 'aquatic-life', en: 'Freshwater life', ar: 'كائنات المياه العذبة' },
  { id: 'genetics', en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' },
];

const norm = (s: string) => s.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^a-z0-9\u0600-\u06FF]+/g, ' ').replace(/\s+/g, ' ').trim();

// A pasted list may hold slide ids, English titles or Arabic titles, one per line or separated by commas.
// A line matches when it equals a title, or is contained in one and is long enough to mean something.
export function resolveList(text: string): string[] {
  const lines = text.split(/[\n,،;]+/).map((line) => norm(line)).filter((line) => line.length >= 4);
  const found = new Set<string>();
  for (const line of lines) {
    for (const specimen of specimens) {
      const id = norm(specimen.id);
      const en = norm(specimen.title.en);
      const ar = norm(specimen.title.ar);
      if (line === id || line === en || line === ar || (en.length > 6 && (en.includes(line) || line.includes(en))) || (ar.length > 6 && (ar.includes(line) || line.includes(ar)))) found.add(specimen.id);
    }
  }
  return [...found];
}

export function readScope(): Scope {
  try {
    const v = JSON.parse(readStored(KEY) || 'null') as Partial<Scope> | null;
    if (!v || typeof v !== 'object') return { kind: 'all' };
    if (v.kind === 'unit' && typeof v.subject === 'string' && typeof v.unit === 'string' && DEPARTMENTS.some((d) => d.id === v.subject)) return { kind: 'unit', subject: v.subject as DepartmentId, unit: v.unit };
    if (v.kind === 'list' && Array.isArray(v.ids) && v.ids.length) return { kind: 'list', ids: v.ids.filter((id): id is string => typeof id === 'string' && specimens.some((s) => s.id === id)), label: typeof v.label === 'string' ? v.label : '' };
    return { kind: 'all' };
  } catch { return { kind: 'all' }; }
}

export function writeScope(scope: Scope) { writeStored(KEY, JSON.stringify(scope)); }

// The slide ids this scope covers, or null for "the whole atlas".
export function scopeIds(scope: Scope): Set<string> | null {
  if (scope.kind === 'all') return null;
  if (scope.kind === 'list') return new Set(scope.ids);
  const ids = specimens.filter((s) => s.department === scope.subject && inSubcategory(scope.subject, s, scope.unit)).map((s) => s.id);
  return new Set(ids);
}

export function scopeLabel(scope: Scope, lang: 'en' | 'ar'): string {
  const ar = lang === 'ar';
  if (scope.kind === 'all') return ar ? 'كل الشرائح' : 'All slides';
  if (scope.kind === 'list') return ar ? `قائمة المحاضرة (${scope.ids.length})` : `Your lecture list (${scope.ids.length})`;
  const subject = DEPARTMENTS.find((d) => d.id === scope.subject);
  const unit = subcategoryOptions(scope.subject, specimens.filter((s) => s.department === scope.subject)).find((u) => u.id === scope.unit);
  return `${subject ? subject[lang] : scope.subject} · ${unit ? unit.label[lang] : scope.unit}`;
}
