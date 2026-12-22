import { Link } from 'react-router-dom';
import { specimens } from '../data/scientificData';
import { clinicalNotes } from '../data/clinicalNotes';
import { plantNotes } from '../data/plantNotes';
import { animalNotes } from '../data/animalNotes';
import { SpeakButton } from './SpeakButton';

type Lang = 'en' | 'ar';
type AnyNote = { recognize?: Record<Lang, string>; function?: Record<Lang, string>; clinical?: Record<Lang, string>; compare?: Record<Lang, string>; functionLabel?: Record<Lang, string>; source: { title: string; url: string } };

export function slideNote(id: string) {
  return (clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id]) as AnyNote | undefined;
}

export function hasNote(id: string) {
  return !!(clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id]);
}

// Shown after an answer: why this is the answer. Uses the sourced study note when the slide has one;
// otherwise the slide's own short description already shown in the microscope. Nothing is invented here.
export function ExplainCard({ id, lang }: { id: string; lang: Lang }) {
  const ar = lang === 'ar';
  const spec = specimens.find((s) => s.id === id);
  if (!spec) return null;
  const note = (clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id]) as AnyNote | undefined;
  const row = (label: string, text?: Record<Lang, string>) => (text ? <p><b>{label}</b>{text[lang]}</p> : null);
  return (
    <aside className="clinical-note explain-card" aria-label={ar ? 'ليه دي الإجابة' : 'Why this is the answer'}>
      <p><b>{ar ? 'الإجابة: ' : 'Answer: '}</b>{spec.title[lang]}</p>
      {/* Hear the scientific name out loud: the button reads the English name with the English voice. */}
      <SpeakButton text={spec.title.en} lang="en" />
      {note ? (
        <>
          {row(ar ? 'ازاي تتعرف عليها: ' : 'How to recognize it: ', note.recognize)}
          {row(ar ? 'الوظيفة: ' : 'Function: ', note.function)}
          {row(ar ? 'النقطة الإكلينيكية: ' : 'Clinical point: ', note.clinical)}
          {row(ar ? 'مقارنة: ' : 'Comparison: ', note.compare)}
          <small>{ar ? 'المصدر: ' : 'Source: '}<a href={note.source.url} target="_blank" rel="noreferrer">{note.source.title}</a>{ar ? ' · للمذاكرة فقط. الوصف للمجموعة مش للعينة بالذات.' : ' · For study only. Describes the group, not this exact specimen.'}</small>
        </>
      ) : (
        <>
          <small>{ar ? 'مفيش ملاحظة مصدرها مراجع لسه للشريحة دي، فمش هنألف شرح.' : 'This slide has no sourced study note yet, so no explanation is made up.'}</small>
          {' '}<Link to={`/microscope?slide=${id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link>
        </>
      )}
    </aside>
  );
}
