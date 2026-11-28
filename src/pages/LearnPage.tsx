import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { AiHelper } from '../components/AiHelper';
import { ExplainCard, slideNote } from '../components/ExplainCard';

// Learn mode: every slide with its name, a two-sentence "how to tell it apart" taken from the sourced note, and a
// labels toggle so a student can hide the name and test themselves. Nothing is stored on the device.
const pool = specimens.filter((s) => specimenMedia[s.id]);
const subjects: { id: DepartmentId | 'all'; en: string; ar: string }[] = [
  { id: 'all', en: 'All subjects', ar: 'كل المواد' },
  { id: 'histology', en: 'Tissues', ar: 'الأنسجة' },
  { id: 'hematology', en: 'Blood cells', ar: 'خلايا الدم' },
  { id: 'microbiology', en: 'Microorganisms', ar: 'كائنات دقيقة' },
  { id: 'parasitology', en: 'Parasitology', ar: 'طفيليات' },
  { id: 'botany', en: 'Plant slides', ar: 'شرائح نباتية' },
  { id: 'zoology', en: 'Zoology', ar: 'علم الحيوان' },
  { id: 'aquatic-life', en: 'Freshwater life', ar: 'كائنات المياه العذبة' },
  { id: 'genetics', en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' },
];

function firstTwo(text: string) {
  const parts = text.match(/[^.!?؟]+[.!?؟]+(\s|$)/g);
  return (parts ? parts.slice(0, 2).join('') : text).trim();
}

export function LearnPage() {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const [subject, setSubject] = useState<DepartmentId | 'all'>('histology');
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const [labels, setLabels] = useState(true);
  const [revealed, setRevealed] = useState(false);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool.filter((s) => (subject === 'all' || s.department === subject) && (!q || s.title.en.toLowerCase().includes(q) || s.title.ar.includes(q)));
  }, [subject, query]);

  const safeIndex = Math.min(index, Math.max(0, list.length - 1));
  const cur = list[safeIndex];
  useEffect(() => { setRevealed(false); }, [safeIndex, subject, query, labels]);
  const go = (d: number) => { if (list.length) setIndex((safeIndex + d + list.length) % list.length); };
  const random = () => { if (list.length > 1) { let n = safeIndex; while (n === safeIndex) n = Math.floor(Math.random() * list.length); setIndex(n); } };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'ArrowRight') go(ar ? -1 : 1);
      if (e.key === 'ArrowLeft') go(ar ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const note = cur ? slideNote(cur.id) : undefined;
  const show = labels || revealed;

  return (
    <div className="page page-challenge learn-page">
      <div className="eyebrow">{ar ? 'وضع التعلّم' : 'LEARN MODE'}</div>
      <h1 className="chal-title">{ar ? 'اتعلّم الشرائح واحدة واحدة' : 'Learn the slides one by one'}</h1>
      <p className="chal-lead">{ar ? 'كل شريحة باسمها وازاي تفرّقها. اقفل الأسماء لو عايز تختبر نفسك.' : 'Each slide with its name and how to tell it apart. Hide the names to test yourself.'}</p>

      <div className="spot-chips">{subjects.map((s) => <button key={s.id} className={subject === s.id ? 'is-active' : ''} onClick={() => { setSubject(s.id); setIndex(0); }}>{s[lang]}</button>)}</div>
      <p className="learn-tools">
        <input type="search" value={query} onChange={(e) => { setQuery(e.target.value); setIndex(0); }} placeholder={ar ? 'دوّر باسم الشريحة' : 'Search by slide name'} aria-label={ar ? 'دوّر باسم الشريحة' : 'Search by slide name'} />
        <label className="learn-toggle"><input type="checkbox" checked={labels} onChange={(e) => setLabels(e.target.checked)} /> {ar ? 'اظهر الأسماء' : 'Show labels'}</label>
      </p>

      {!cur && <p className="chal-hint">{ar ? 'مفيش شرائح بالاسم ده.' : 'No slides match.'}</p>}
      {cur && (
        <>
          <div className="chal-bar"><span>{safeIndex + 1} / {list.length}</span></div>
          <div className="chal-photo"><img src={specimenMedia[cur.id].src} alt={show ? cur.title[lang] : ''} /></div>
          <div className="learn-nav">
            <button className="button" onClick={() => go(-1)}>{ar ? 'السابقة' : 'Previous'}</button>
            <button className="button" onClick={random}>{ar ? 'عشوائي' : 'Random'}</button>
            <button className="button button-primary" onClick={() => go(1)}>{ar ? 'التالية' : 'Next'}</button>
          </div>
          {!show && <button className="button button-primary" onClick={() => setRevealed(true)}>{ar ? 'اكشف الاسم' : 'Reveal the name'}</button>}
          {show && (
            <>
              <h2 className="learn-name">{cur.title[lang]}</h2>
              {note?.recognize
                ? <p className="learn-tell"><b>{ar ? 'ازاي تفرّقها: ' : 'How to tell it apart: '}</b>{firstTwo(note.recognize[lang])}</p>
                : <p className="chal-hint">{ar ? 'مفيش ملاحظة مصدرها مراجع لسه للشريحة دي، فمش هنألف شرح.' : 'This slide has no sourced study note yet, so no explanation is made up.'}</p>}
              {note && <AiHelper slideId={cur.id} lang={lang} />}
              <details>
                <summary>{ar ? 'الشرح الكامل والمصدر' : 'Full note and source'}</summary>
                <ExplainCard id={cur.id} lang={lang} />
              </details>
              <p><Link to={`/microscope?slide=${cur.id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link></p>
            </>
          )}
        </>
      )}
    </div>
  );
}
