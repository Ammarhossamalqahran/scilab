import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { slideNote } from '../components/ExplainCard';

// Viva practice: oral-exam style questions about a slide. Every question is built from the slide's sourced study note and
// the model answer is that note's own text with its source link. Slides with no sourced note are left out, so nothing is invented.
const pool = specimens.filter((s) => specimenMedia[s.id] && slideNote(s.id));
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

export function VivaPage() {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const [subject, setSubject] = useState<DepartmentId | 'all'>('all');
  const list = useMemo(() => pool.filter((s) => subject === 'all' || s.department === subject), [subject]);
  const [pick, setPick] = useState(0);
  const [shown, setShown] = useState<Record<string, boolean>>({});
  const pickRandom = () => { if (list.length) setPick(Math.floor(Math.random() * list.length)); };
  useEffect(() => { pickRandom(); setShown({}); }, [subject]); // eslint-disable-line react-hooks/exhaustive-deps

  const cur = list[Math.min(pick, list.length - 1)];
  const note = cur ? slideNote(cur.id) : undefined;
  const qs: { key: string; q: string; a: string }[] = [];
  if (cur && note) {
    if (note.recognize) qs.push({ key: 'r', q: ar ? 'إزاي تتعرف على الشريحة دي وايه مميزاتها؟' : 'How would you recognise this slide? What are its key features?', a: note.recognize[lang] });
    if (note.function) qs.push({ key: 'f', q: ar ? 'ايه وظيفة التركيب ده؟' : 'What is the function of this structure?', a: note.function[lang] });
    if (note.clinical) qs.push({ key: 'c', q: ar ? 'ايه النقطة الإكلينيكية المرتبطة بيه؟' : 'What is the clinical point linked to it?', a: note.clinical[lang] });
    if (note.compare) qs.push({ key: 'm', q: ar ? 'ازاي تفرّقه عن اللي شبهه؟' : 'How does it compare with a related structure?', a: note.compare[lang] });
  }

  return (
    <div className="page page-challenge viva-page">
      <div className="eyebrow">{ar ? 'فايفا' : 'VIVA'}</div>
      <h1 className="chal-title">{ar ? 'تدرّب على أسئلة الفايفا' : 'Practise viva questions'}</h1>
      <p className="chal-lead">{ar ? 'شريحة واحدة وأسئلة شفوية عليها. جاوب في دماغك الأول وبعدين اكشف الإجابة. الأسئلة والإجابات من الملاحظات المصدرها مراجع بس.' : 'One slide and oral-style questions. Answer in your head first, then reveal. Questions and answers come only from sourced notes.'}</p>
      <div className="spot-chips">{subjects.map((s) => <button key={s.id} className={subject === s.id ? 'is-active' : ''} onClick={() => setSubject(s.id)}>{s[lang]}</button>)}</div>
      {!cur && <p className="chal-hint">{ar ? 'مفيش شرايح بملاحظات في المادة دي.' : 'No slides with sourced notes in this subject.'}</p>}
      {cur && note && (
        <>
          <div className="chal-photo"><img src={specimenMedia[cur.id].src} alt="" /></div>
          <div className="learn-nav"><button className="button button-primary" onClick={() => { pickRandom(); setShown({}); }}>{ar ? 'شريحة تانية' : 'Another slide'}</button></div>
          <h2 className="learn-name">{ar ? 'ايه الشريحة دي؟' : 'What is this slide?'}</h2>
          <div className="viva-q">
            <button className="button" onClick={() => setShown((s) => ({ ...s, name: !s.name }))}>{shown.name ? (ar ? 'اخفي الاسم' : 'Hide the name') : (ar ? 'اكشف الاسم' : 'Reveal the name')}</button>
            {shown.name && <p><b>{cur.title[lang]}</b> · <Link to={`/microscope?slide=${cur.id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link></p>}
          </div>
          {qs.map((x) => (
            <div className="viva-q" key={x.key}>
              <p><b>{x.q}</b></p>
              <button className="button" onClick={() => setShown((s) => ({ ...s, [x.key]: !s[x.key] }))}>{shown[x.key] ? (ar ? 'اخفي الإجابة' : 'Hide answer') : (ar ? 'اكشف الإجابة' : 'Show answer')}</button>
              {shown[x.key] && <p className="clinical-note">{x.a}</p>}
            </div>
          ))}
          <small>{ar ? 'المصدر: ' : 'Source: '}<a href={note.source.url} target="_blank" rel="noreferrer">{note.source.title}</a>{ar ? ' · للمذاكرة فقط. الوصف للمجموعة مش للعينة بالذات. الترجمة العربية محتاجة مراجعة متخصص.' : ' · For study only. Describes the group, not this exact specimen. The Arabic is a translation that needs specialist review.'}</small>
        </>
      )}
    </div>
  );
}
