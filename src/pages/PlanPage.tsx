import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { matchNotes, buildPlan } from '../lib/studyPlan';
import { readStored, writeStored } from '../lib/sessionStore';
import { readCards } from '../data/flashcards';
import { readProgress, weakPoints } from '../data/examProgress';
import { readScope, scopeIds } from '../lib/syllabusScope';
import { slideNote } from '../components/ExplainCard';

const MAX_CHARS = 200000;
const KEY = 'scilab-plan';
const DAY_CHOICES = [3, 5, 7, 10, 14, 21];

type Saved = { text: string; days: number; dropped: string[]; ran: boolean; examDate?: string };
type Source = 'countdown' | 'wrong' | 'notes';

// The practical date, as a plain yyyy-mm-dd from the date field, and the days between today and it.
const daysUntil = (iso: string) => {
  const target = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(target.getTime())) return 0;
  const today = new Date(); today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
};

// A reverse plan: the days run from today up to the day before the exam, and the slides are dealt out
// strongest first so the weakest ones land on the last days, nearest the exam.
function countdownPlan(ids: string[], until: number): { day: number; date: string; ids: string[] }[] {
  if (until <= 0 || ids.length === 0) return [];
  const days = Math.min(until, 60);
  const per = Math.ceil(ids.length / days);
  const out: { day: number; date: string; ids: string[] }[] = [];
  for (let d = 0; d < days; d++) {
    const chunk = ids.slice(d * per, (d + 1) * per);
    const date = new Date(); date.setDate(date.getDate() + d);
    out.push({ day: d + 1, date: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`, ids: chunk });
  }
  return out.filter((entry) => entry.ids.length > 0);
}

// The slides the student actually got wrong: flashcards they missed, and the slides the exam room
// marked wrong. This is the plan's default source, because a plan built from real mistakes is the
// one a student keeps up with; pasted notes stay available.
function wrongSlides(): string[] {
  const ids = new Set<string>();
  for (const [id, card] of Object.entries(readCards())) if (card.misses > 0) ids.add(id);
  for (const entry of weakPoints(readProgress(), 400)) ids.add(entry.id);
  return [...ids].filter((id) => specimens.some((s) => s.id === id));
}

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
      examDate: typeof v.examDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v.examDate) ? v.examDate : '',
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
  const wrong = useMemo(() => wrongSlides(), []);
  const [examDate, setExamDate] = useState(saved.current.examDate ?? '');
  const [source, setSource] = useState<Source>(() => (saved.current.examDate ? 'countdown' : wrong.length >= 3 ? 'wrong' : 'notes'));

  const matches = useMemo(() => (ran ? matchNotes(text) : []), [ran, text]);
  const kept = matches.filter((m) => !dropped.has(m.id));
  const wrongKept = wrong.filter((id) => !dropped.has(id));
  const plan = useMemo(() => buildPlan(source === 'wrong' ? wrongKept : kept.map((m) => m.id), days), [source, wrongKept, kept, days]);
  const title = (id: string) => specimens.find((s) => s.id === id)!.title[lang];
  const until = examDate ? daysUntil(examDate) : 0;
  // Strongest first: a slide missed once sits earlier, a slide missed several times sits next to the exam.
  const countdownIds = useMemo(() => {
    const book = readCards();
    const weighted = [...wrong].sort((a, b) => (book[a]?.misses ?? 0) - (book[b]?.misses ?? 0));
    if (weighted.length) return weighted;
    const ids = scopeIds(readScope());
    return ids ? [...ids].filter((id) => specimens.some((s) => s.id === id)) : [];
  }, [wrong]);
  const countdown = useMemo(() => countdownPlan(countdownIds, until), [countdownIds, until]);

  // Debounced so a long paste is written once, not on every keystroke.
  useEffect(() => {
    const t = window.setTimeout(() => {
      writeStored(KEY, JSON.stringify({ text, days, dropped: [...dropped], ran, examDate } satisfies Saved));
    }, 350);
    return () => window.clearTimeout(t);
  }, [text, days, dropped, ran, examDate]);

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
      <h1 className="study-title">{ar ? 'خطة مذاكرة من غلطاتك' : 'A study plan from your mistakes'}</h1>
      <p className="study-lead">{ar ? 'الخطة بتتبني من الشرائح اللي غلطت فيها في السبوت تيست والفلاش كاردز وقاعة الامتحان، ومتوزعة على أيام. ولو حابب، ابدأ من ملاحظات محاضرتك بدل كده.' : 'The plan is built from the slides you got wrong in the spot test, the flashcards and the exam room, spread over days. If you prefer, start from your lecture notes instead.'}</p>
      <p className="plan-note" role="note"><b>{ar ? 'ملاحظاتك وخططتك بتتحفظ على جهازك: ' : 'Kept on your device: '}</b>{ar ? 'لو عملت ريفريش أو رجعت للصفحة بكرة، هتلاقي الملاحظات والخطة زي ما سيبتها. مفيش حاجة بتترفع للسيرفر.' : 'a refresh or a visit tomorrow finds your notes and plan as you left them. Nothing is uploaded.'}</p>

      <div className="plan-export">
        <button type="button" className="button" onClick={() => window.print()}>{ar ? 'تصدير PDF للمراجعة' : 'Export a PDF to revise from'}</button>
        <small>{ar ? 'ملاحظاتك والشرائح اللي غلطت فيها، في ورقة واحدة تطبعها أو تحفظها PDF.' : 'Your notes and the slides you got wrong, on one sheet you can print or save as PDF.'}</small>
      </div>

      <section className="print-export" aria-hidden="true">
        <h1>{ar ? 'مراجعة قبل الفايفا' : 'Revise before the viva'}</h1>
        <p className="print-export-meta">{new Date().toLocaleDateString(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}{examDate ? ` · ${ar ? 'الامتحان' : 'Exam'}: ${examDate}` : ''}</p>
        {text.trim() && (<>
          <h2>{ar ? 'ملاحظاتي' : 'My notes'}</h2>
          <div className="print-export-notes">
            {text.split(/\r?\n/).map((line, i) => {
              const firstStrong = line.trim().match(/[A-Za-z\u0600-\u06FF]/)?.[0] ?? '';
              const dir = /[A-Za-z]/.test(firstStrong) ? 'ltr' : 'rtl';
              return <p key={i} dir={dir} style={dir === 'ltr' ? { textAlign: 'left' } : undefined}>{line || ' '}</p>;
            })}
          </div>
        </>)}
        <h2>{ar ? `الشرائح اللي غلطت فيها (${wrong.length})` : `Slides I got wrong (${wrong.length})`}</h2>
        {wrong.length === 0
          ? <p>{ar ? 'مفيش غلطات مسجّلة.' : 'No mistakes recorded.'}</p>
          : <ol>{wrong.map((id) => {
              const note = slideNote(id)?.recognize?.[lang];
              return <li key={id}><b>{title(id)}</b>{note && <span> — {note}</span>}</li>;
            })}</ol>}
        <p className="print-export-foot">{ar ? 'مجهرك · مجهر افتراضي لامتحان العملي' : 'Mijharak · a virtual lab for the practical'}</p>
      </section>

      <div className="plan-sources" role="tablist" aria-label={ar ? 'مصدر الخطة' : 'Plan source'}>
        <button type="button" role="tab" aria-selected={source === 'countdown'} className={`plan-source${source === 'countdown' ? ' is-active' : ''}`} onClick={() => setSource('countdown')}>
          {ar ? 'عدّاد الامتحان' : 'Exam countdown'}
        </button>
        <button type="button" role="tab" aria-selected={source === 'wrong'} className={`plan-source${source === 'wrong' ? ' is-active' : ''}`} onClick={() => setSource('wrong')}>
          {ar ? `غلطاتي · ${wrong.length}` : `My mistakes · ${wrong.length}`}
        </button>
        <button type="button" role="tab" aria-selected={source === 'notes'} className={`plan-source${source === 'notes' ? ' is-active' : ''}`} onClick={() => setSource('notes')}>
          {ar ? 'ملاحظات محاضرة' : 'Lecture notes'}
        </button>
      </div>

      {source === 'countdown' ? (
        <section className="plan-countdown">
          <label className="plan-date">
            <span>{ar ? 'تاريخ الامتحان العملي' : 'Practical exam date'}</span>
            <input type="date" value={examDate} min={new Date().toISOString().slice(0, 10)} onChange={(e) => setExamDate(e.target.value)} />
          </label>
          {!examDate && <p className="study-empty">{ar ? 'حدد تاريخ الامتحان، وهنعمل خطة بترجع من النهارده لحد اليوم اللي قبله.' : 'Set the exam date and we build a plan from today up to the day before it.'}</p>}
          {examDate && until <= 0 && <p className="study-empty">{ar ? 'التاريخ ده عدّى. اختار تاريخ جديد.' : 'That date has passed. Pick a new one.'}</p>}
          {examDate && until > 0 && (
            <>
              <p className="plan-countdown-head"><b>{ar ? `باقي ${until} يوم` : `${until} days to go`}</b> <small>{ar ? `· ${countdown.length} يوم مذاكرة · ${countdownIds.length} شريحة` : `· ${countdown.length} study days · ${countdownIds.length} slides`}</small></p>
              {countdown.length === 0 && <p className="study-empty">{ar ? 'مفيش شرائح نعمل منها الخطة. اعمل سبوت تيست الأول أو حدد نطاق الأسئلة.' : 'No slides to plan from yet. Take a spot test first, or set the question scope.'}</p>}
              {countdown.map((d) => (
                <div key={d.day} className="plan-day">
                  <h2>{ar ? `اليوم ${d.day}` : `Day ${d.day}`} <small>· {d.date} · ({d.ids.length})</small></h2>
                  <ul>
                    {d.ids.map((id) => <li key={id}><Link to={`/microscope?slide=${id}`}>{title(id)}</Link></li>)}
                  </ul>
                </div>
              ))}
              {countdown.length > 0 && (
                <p className="plan-note">
                  <Link to={`/study?deck=${countdownIds.slice(0, 40).join(',')}`}>{ar ? 'ذاكرهم فلاش كاردز' : 'Study them as flashcards'}</Link> · <Link to="/mock">{ar ? 'امتحان شامل بالوقت' : 'Timed mock'}</Link>
                </p>
              )}
            </>
          )}
        </section>
      ) : source === 'wrong' ? (
        <section className="plan-wrong">
          {wrong.length === 0 ? (
            <p className="study-empty">{ar ? 'مفيش غلطات مسجّلة لسه. اعمل سبوت تيست أو ذاكر بالفلاش كاردز، وأي شريحة تغلط فيها هتظهر هنا لوحدها.' : 'No mistakes recorded yet. Take a spot test or study with the flashcards, and every slide you miss shows up here by itself.'}</p>
          ) : (
            <>
              <p className="plan-note">{ar ? `${wrong.length} شريحة غلطت فيها. اتوزعوا على ${days} أيام. شيل أي شريحة مش عايزها، أو غيّر عدد الأيام.` : `${wrong.length} slides you got wrong, spread over ${days} days. Remove any you do not want, or change the number of days.`}</p>
              <div className="plan-controls">
                <label>{ar ? 'عدد الأيام ' : 'Days '}
                  <select value={days} onChange={(e) => setDays(Number(e.target.value))}>{DAY_CHOICES.map((d) => <option key={d} value={d}>{d}</option>)}</select>
                </label>
                <Link className="button" to={`/study?deck=${wrongKept.slice(0, 40).join(',')}`}>{ar ? 'ذاكرهم فلاش كاردز دلوقتي' : 'Study them as flashcards now'}</Link>
              </div>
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
            </>
          )}
        </section>
      ) : (
      <>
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
      </>
      )}
    </div>
  );
}
