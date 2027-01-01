import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { ExplainCard, slideNote } from '../components/ExplainCard';

// "Which slide does this sentence describe?" Uses the sourced study notes. Nothing is stored; the score lives in this page only.
const COUNT = 10;
type Q = { id: string; options: string[] };

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

const pool = specimens.filter((s) => specimenMedia[s.id] && slideNote(s.id)?.recognize);

function build(lang: 'en' | 'ar'): Q[] {
  // one question per distinct note, so two slides that share a note are never the right and a wrong answer together
  const seen = new Set<unknown>();
  const picks = shuffle(pool).filter((s) => { const n = slideNote(s.id); if (seen.has(n)) return false; seen.add(n); return true; }).slice(0, COUNT);
  return picks.map((s) => {
    const note = slideNote(s.id);
    const right = s.title[lang];
    const wrong = shuffle(pool.filter((x) => slideNote(x.id) !== note && x.title[lang] !== right && x.department === s.department));
    const titles = new Set<string>();
    for (const w of wrong) { if (titles.size >= 3) break; titles.add(w.title[lang]); }
    if (titles.size < 3) for (const w of shuffle(pool.filter((x) => slideNote(x.id) !== note && x.title[lang] !== right))) { if (titles.size >= 3) break; titles.add(w.title[lang]); }
    return { id: s.id, options: shuffle([right, ...titles]) };
  });
}

export function NoteQuizPage() {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const [round, setRound] = useState(0);
  const qs = useMemo(() => build(lang), [lang, round]); // eslint-disable-line react-hooks/exhaustive-deps
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const q = qs[index];
  const done = index >= qs.length;
  const note = q ? slideNote(q.id) : undefined;
  const right = q ? specimens.find((s) => s.id === q.id)!.title[lang] : '';

  function again() { setRound((r) => r + 1); setIndex(0); setScore(0); setChosen(null); }

  return (
    <div className="page page-challenge" data-live-round={!done ? '1' : undefined}>
      <div className="eyebrow">{ar ? 'اختبار الجمل' : 'SENTENCE QUIZ'}</div>
      <h1 className="chal-title">{ar ? 'أنهي شريحة بتوصفها الجملة دي؟' : 'Which slide does this sentence describe?'}</h1>
      <p className="chal-lead">{ar ? 'الجمل من ملاحظات المذاكرة ذات المصدر. النتيجة مبتتحفظش.' : 'Sentences come from the sourced study notes. Your score is not saved.'}</p>
      {!done && q && note && (
        <>
          <div className="chal-bar"><span>{index + 1} / {qs.length}</span><span>{ar ? 'صح' : 'Right'} {score}</span></div>
          <blockquote className="chal-panel" dir="auto">{note.recognize![lang]}</blockquote>
          <div className="chal-options">
            {q.options.map((o) => {
              const state = chosen !== null ? (o === right ? ' is-right' : o === chosen ? ' is-wrong' : '') : '';
              return <button key={o} className={`chal-option${state}`} disabled={chosen !== null} onClick={() => { setChosen(o); if (o === right) setScore((s) => s + 1); }}>{o}</button>;
            })}
          </div>
          {chosen !== null && (
            <>
              <div className="chal-photo"><img src={specimenMedia[q.id].src} alt={right} /></div>
              <ExplainCard id={q.id} lang={lang} />
              <button className="button button-primary" autoFocus onClick={() => { setChosen(null); setIndex((i) => i + 1); }}>{index + 1 >= qs.length ? (ar ? 'شوف النتيجة' : 'See result') : (ar ? 'التالي' : 'Next')}</button>
            </>
          )}
        </>
      )}
      {done && (
        <div className="chal-panel">
          <h2>{ar ? `نتيجتك: ${score} من ${qs.length}` : `Your score: ${score} of ${qs.length}`}</h2>
          <button className="button button-primary" onClick={again}>{ar ? 'جولة جديدة' : 'New round'}</button>{' '}
          <Link className="button" to="/spot">{ar ? 'سبوت تيست' : 'Spot test'}</Link>
        </div>
      )}
    </div>
  );
}
