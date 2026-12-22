import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { matchNotes, buildPlan } from '../lib/studyPlan';
import { readStored, writeStored } from '../lib/sessionStore';

const MAX_CHARS = 200000;
const KEY = 'scilab-plan';
const DAY_CHOICES = [3, 5, 7, 10, 14, 21];

type Saved = { text: string; days: number; dropped: string[]; ran: boolean };

// The notes, the day count and the plan are kept on the device, so a refresh (or coming back the next
// day) finds the plan as it was left. Nothing is uploaded; the note text never leaves the browser.
function readSaved(): Saved {
  try {
    const v = JSON.parse(readStored(KEY) || 'null') as Partial<Saved> | null;
    if (!v || typeof v !== 'object') return { text: '', days: 7, dropped: [], ran: false };
    return {
      text: typeof v.text === 'string' ? v.text.slice(0, MAX_CHARS) : '',
      days: DAY_CHOICES.includes(Number(v.days)) ? Number(v.days) : 7,
      dropped: Array.isArray(v.dropped) ? v.dropped.filter((id): id is string => typeof id === 'string') : [],
      ran: v.ran === true,
    };
  } catch { return { text: '', days: 7, dropped: [], ran: false }; }
}

export function PlanPage() {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const saved = useRef<Saved>(readSaved());
  const [text, setText] = useState(saved.current.text);
  const [days, setDays] = useState(saved.current.days);
  const [ran, setRan] = useState(saved.current.ran);
  const [fileMsg, setFileMsg] = useState('');
  const [dropped, setDropped] = useState<Set<string>>(() => new Set(saved.current.dropped));

  const matches = useMemo(() => (ran ? matchNotes(text) : []), [ran, text]);
  const kept = matches.filter((m) => !dropped.has(m.id));
  const plan = useMemo(() => buildPlan(kept.map((m) => m.id), days), [kept, days]);
  const title = (id: string) => specimens.find((s) => s.id === id)!.title[lang];

  // Debounced so a long paste is written once, not on every keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      writeStored(KEY, JSON.stringify({ text, days, dropped: [...dropped], ran } satisfies Saved));
    }, 350);
    return () => window.clearTimeout(t);
  }, [text, days, dropped, ran]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    if (!/\.(txt|md|csv)$/i.test(f.name) && !f.type.startsWith('text/')) { setFileMsg(ar ? 'بنقرأ ملفات نصية بس (txt أو md). انسخ النص من الـ PDF أو الوورد والصقه هنا.' : 'Only text files (txt, md) can be read. Copy the text out of your PDF or Word file and paste it here.'); return; }
    const t = await f.text();
    setText(t.slice(0, MAX_CHARS)); setRan(false); setDropped(new Set());
    setFileMsg(ar ? `اتقرا ${f.name} على جهازك، مفيش حاجة اترفعت.` : `Read ${f.name} on your device. Nothing was uploaded.`);
  }

  function clearPlan() {
    setText(''); setRan(false); setDropped(new Set()); setFileMsg('');
    writeStored(KEY, null);
  }

  return (
    <div className="page page-plan">
      <div className="eyebrow">{ar ? 'خطة مذاكرة' : 'STUDY PLAN'}</div>
      <h1 className="study-title">{ar ? 'خطة مذاكرة من ملاحظاتك' : 'A study plan from your notes'}</h1>
      <p className="study-lead">{ar ? 'الصق ملاحظات المحاضرة أو ارفع ملف نصي، وهنطلعلك الشرائح اللي اسمها مذكور فيها ونوزعها على أيام.' : 'Paste your lecture notes or open a text file. We find the slides whose names appear in them and spread them over days.'}</p>
      <p className="plan-note" role="note"><b>{ar ? 'ملاحظاتك وخططتك بتتحفظ على جهازك: ' : 'Kept on your device: '}</b>{ar ? 'لو عملت ريفريش أو رجعت للصفحة بكرة، هتلاقي الملاحظات والخطة زي ما سيبتها. مفيش حاجة بتترفع للسيرفر.' : 'a refresh or a visit tomorrow finds your notes and plan as you left them. Nothing is uploaded.'}</p>

      <textarea className="plan-text" value={text} maxLength={MAX_CHARS} onChange={(e) => { setText(e.target.value); setRan(false); setDropped(new Set()); }} placeholder={ar ? 'الصق ملاحظاتك هنا...' : 'Paste your notes here...'} rows={8} dir="auto" />
      <div className="plan-controls">
        <label className="button">
          {ar ? 'افتح ملف نصي' : 'Open a text file'}
          <input type="file" accept=".txt,.md,.csv,text/plain" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        </label>
        <label>{ar ? 'عدد الأيام ' : 'Days '}
          <select value={days} onChange={(e) => setDays(Number(e.target.value))}>{DAY_CHOICES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
        </label>
        <button className="button button-primary" disabled={text.trim().length < 5} onClick={() => { setRan(true); setDropped(new Set()); }}>{ar ? 'اعمل الخطة' : 'Make the plan'}</button>
        {(text.length > 0 || ran) && <button className="button" onClick={clearPlan}>{ar ? 'امسح الملاحظات والخطة' : 'Clear notes and plan'}</button>}
      </div>
      {fileMsg && <p className="plan-note">{fileMsg}</p>}

      {ran && (
        <section className="plan-result">
          <p className="plan-note">{ar
            ? `لقينا ${matches.length} شريحة من ${specimens.length}. المطابقة بالاسم بس، فممكن تفوتنا شرائح أو تيجي شريحة مش مقصودة. شيل أي شريحة مش عايزها.`
            : `Found ${matches.length} of ${specimens.length} slides. Matching is by name only, so some slides may be missed or a wrong one may appear. Remove any you do not want.`}</p>
          {plan.length === 0 && <p className="study-empty">{ar ? 'مفيش شرائح اتطابقت. جرب تكتب أسماء العينات بالإنجليزي زي ما هي في المجهر.' : 'No slides matched. Try the English slide names as they appear in the microscope.'}</p>}
          {plan.map((d) => (
            <div key={d.day} className="plan-day">
              <h2>{ar ? `اليوم ${d.day}` : `Day ${d.day}`} <small>({d.ids.length})</small></h2>
              <ul>
                {d.ids.map((id) => (
                  <li key={id}>
                    <Link to={`/microscope?slide=${id}`}>{title(id)}</Link>
                    <button className="plan-x" aria-label={ar ? 'شيل' : 'Remove'} onClick={() => setDropped((s) => new Set(s).add(id))}>×</button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {plan.length > 0 && <p className="plan-note"><Link to="/study">{ar ? 'ذاكرهم فلاش كاردز' : 'Revise them as flashcards'}</Link> · <Link to="/spot">{ar ? 'اتختبر في سبوت تيست' : 'Test yourself in the spot test'}</Link></p>}
        </section>
      )}
    </div>
  );
}
