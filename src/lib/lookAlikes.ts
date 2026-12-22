import { specimens, type ScientificSpecimen } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { subcategories, specimenMatches } from '../data/subcategories';

const pool = specimens.filter((s) => specimenMedia[s.id]);

// Slides to compare with: same subject and same subcategory (matched by words in the slide title), and
// a different slide name. This is the site's own notion of "looks closest", used by the compare page
// and by the drill offered after a wrong answer.
export function lookAlikes(a: ScientificSpecimen, lang: 'en' | 'ar', limit = 8): ScientificSpecimen[] {
  const groups = subcategories[a.department].filter((g) => specimenMatches(a.department, a, g.id));
  const out: ScientificSpecimen[] = [];
  const names = new Set([a.title[lang]]);
  for (const g of groups) {
    for (const s of pool) {
      if (s.department !== a.department || names.has(s.title[lang]) || !specimenMatches(a.department, s, g.id)) continue;
      names.add(s.title[lang]); out.push(s);
      if (out.length >= limit) return out;
    }
  }
  return out;
}

export function lookAlikeIds(id: string, lang: 'en' | 'ar', limit = 3): string[] {
  const specimen = specimens.find((s) => s.id === id);
  if (!specimen) return [];
  return lookAlikes(specimen, lang, limit).map((s) => s.id);
}
