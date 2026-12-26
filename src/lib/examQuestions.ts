import { specimens } from '../data/scientificData';
import { slideNote } from '../components/ExplainCard';
import { lookAlikeIds } from './lookAlikes';

export type BuiltQuestion = { id: string; prompt: string; options: string[]; right: number };

// The slides a doctor can pick from: every slide with a picture, named the way the site names it.
export function slideChoices(lang: 'en' | 'ar') {
  return specimens.map((s) => ({ id: s.id, title: s.title[lang], department: s.department }));
}

// A question is the site's own study note for a slide ("how you recognise it") with four slide names to
// choose from: the right one and three that look closest to it. Nothing is invented; a slide with no
// note and no look-alikes is skipped rather than given a made-up prompt.
export function buildQuestions(ids: string[], lang: 'en' | 'ar'): BuiltQuestion[] {
  const out: BuiltQuestion[] = [];
  for (const id of ids) {
    const specimen = specimens.find((s) => s.id === id);
    if (!specimen) continue;
    const prompt = slideNote(id)?.recognize?.[lang] ?? specimen.description[lang];
    if (!prompt) continue;
    const distractors = lookAlikeIds(id, lang, 3)
      .map((other) => specimens.find((s) => s.id === other))
      .filter((s): s is NonNullable<typeof s> => !!s && s.id !== id)
      .map((s) => s.title[lang]);
    const unique = [...new Set(distractors)].filter((title) => title !== specimen.title[lang]).slice(0, 3);
    if (unique.length < 3) continue;
    const options = [specimen.title[lang], ...unique];
    const right = Math.floor(Math.random() * 4);
    [options[0], options[right]] = [options[right], options[0]];
    out.push({ id, prompt, options, right });
  }
  return out;
}
