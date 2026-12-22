import { useEffect, useMemo, useRef, useState } from 'react';
import { orderFresh, markSeen } from '../lib/recentSeen';
import { useTestGuard } from '../lib/useTestGuard';
import { TestGuardNotice } from '../components/TestGuardNotice';
import { Link, useSearchParams } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { recordResult } from '../data/flashcards';
import { ExplainCard, slideNote } from '../components/ExplainCard';
import { SimilarDrill } from '../components/SimilarDrill';
import { readProgress, recordAnswer, saveProgress } from '../data/examProgress';
import { PROD_URL } from '../lib/dailySpecimen';
import { renderResultCard } from '../lib/resultCard';
import { SyllabusScopePicker } from '../components/SyllabusScopePicker';
import { readScope, scopeIds, type Scope } from '../lib/syllabusScope';

// Spot test, like the real practical: one slide at a time, a timer per slide, then a score and the mistakes.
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
const SECONDS = [30, 45, 60];
const COUNTS = [10, 20, 30];

type Q = { id: string; options: string[] };
type Miss = { id: string; chosen: string | null };
type Row = { id: string; chosen: string | null; right: string };

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function build(subject: DepartmentId | 'all', count: number, lang: 'en' | 'ar', scoped: typeof pool): Q[] {
  const name = (s: { title: { en: string; ar: string } }) => s.title[lang];
  const source = subject === 'all' ? scoped : scoped.filter((s) => s.department === subject);
  // One slide per distinct name, so two photos of the same organism never appear as different answers.
  const seen = new Set<string>();
  const mode = `spot-${subject}`;
  const targets = orderFresh(source, mode).filter((s) => { const n = name(s); if (seen.has(n)) return false; seen.add(n); return true; }).slice(0, count);
  markSeen(mode, targets.map((t) => t.id), source.length);
  return targets.map((t) => {
    // Wrong answers come from the same scope, so a scoped practical never offers a slide the course
    // does not cover as one of the choices.
    const same = scoped.filter((s) => s.department === t.department && name(s) !== name(t));
    // Look-alikes first: other slides of the same kind (same data field) in the same subject, then the rest of the subject.
    const alike = shuffle(same.filter((s) => s.kind === t.kind));
    const choices = same.length >= 3 ? [...alike, ...shuffle(same.filter((s) => s.kind !== t.kind))] : shuffle(scoped.filter((s) => name(s) !== name(t)));
    const names = new Set<string>([name(t)]);
    for (const c of choices) { if (names.size >= 4) break; names.add(name(c)); }
    return { id: t.id, options: shuffle([...names]) };
  });
}

export function SpotPage() {
  const { locale: lang, theme } = usePreferences();
  const ar = lang === 'ar';
  const [phase, setPhase] = useState<'setup' | 'play' | 'done'>('setup');
  const [params] = useSearchParams();
  const guard = useTestGuard(phase === 'play');
  const [subject, setSubject] = useState<DepartmentId | 'all'>('histology');
  // Which slides the questions may come from. "Everything" by default; the chooser narrows it to a
  // subject, one of the site's units, or a list pasted from the course sheet.
  const [scope, setScope] = useState<Scope>(readScope);
  const scopedPool = useMemo(() => { const ids = scopeIds(scope); return ids ? pool.filter((s) => ids.has(s.id)) : pool; }, [scope]);
  const [seconds, setSeconds] = useState(45);
  const [count, setCount] = useState(10);
  // Exam mode: like the real practical. No answer or explanation between slides, answers are shown only at the end.
  const [examMode, setExamMode] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const pickedRef = useRef<string | null>(null);
  const allRef = useRef<Row[]>([]);
  const [review, setReview] = useState<Row[]>([]);
  const [qs, setQs] = useState<Q[]>([]);
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(45);
  const [feedback, setFeedback] = useState<{ chosen: string | null; right: string } | null>(null);
  const [score, setScore] = useState(0);
  const [misses, setMisses] = useState<Miss[]>([]);
  const scoreRef = useRef(0);
  const missRef = useRef<Miss[]>([]);
  const lockRef = useRef(false);
  // The result card is the sharing loop: a student posts the card, a friend taps the link and takes a test.
  const [cardBusy, setCardBusy] = useState(false);
  const [cardError, setCardError] = useState(false);
  const [cardSaved, setCardSaved] = useState(false);

  const available = useMemo(() => {
    const src = subject === 'all' ? scopedPool : scopedPool.filter((s) => s.department === subject);
    return new Set(src.map((s) => s.title[lang])).size;
  }, [subject, lang, scopedPool]);
  const effectiveCount = Math.min(count, available);

  function start(over?: { subject: DepartmentId | 'all'; seconds: number; count: number }) {
    const sub = over?.subject ?? subject, secs = over?.seconds ?? seconds;
    const n = Math.min(over?.count ?? count, new Set((sub === 'all' ? scopedPool : scopedPool.filter((s) => s.department === sub)).map((s) => s.title[lang])).size);
    const list = build(sub, n, lang, scopedPool);
    scoreRef.current = 0; missRef.current = []; lockRef.current = false; allRef.current = []; pickedRef.current = null; setPicked(null); setReview([]);
    guard.reset();
    if (over) { setSubject(sub); setSeconds(secs); setCount(over.count); }
    setQs(list); setIndex(0); setScore(0); setMisses([]); setFeedback(null); setLeft(secs); setPhase('play');
  }
  const quick = () => { setExamMode(false); start({ subject: 'all', seconds: 45, count: 10 }); };
  const mock = () => { setExamMode(true); start({ subject: 'all', seconds: 45, count: 20 }); };
  useEffect(() => { if (params.get('quick') === '1') quick(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function settle(chosen: string | null) {
    if (lockRef.current) return;
    lockRef.current = true;
    const q = qs[index];
    const right = specimens.find((s) => s.id === q.id)!.title[lang];
    const ok = chosen === right;
    if (ok) scoreRef.current += 1; else missRef.current = [...missRef.current, { id: q.id, chosen }];
    saveProgress(recordAnswer(readProgress(), q.id, ok));
    recordResult(q.id, ok);
    setScore(scoreRef.current);
    if (examMode) {
      allRef.current = [...allRef.current, { id: q.id, chosen, right }];
      lockRef.current = false; pickedRef.current = null; setPicked(null);
      if (index + 1 >= qs.length) { setMisses(missRef.current); setReview(allRef.current); setPhase('done'); } else { setIndex(index + 1); setLeft(seconds); }
      return;
    }
    setFeedback({ chosen, right });
  }

  function next() {
    if (!feedback) return;
    lockRef.current = false;
    setFeedback(null);
    if (index + 1 >= qs.length) { setMisses(missRef.current); setPhase('done'); } else { setIndex(index + 1); setLeft(seconds); }
  }

  useEffect(() => {
    if (phase !== 'play' || feedback) return;
    const end = Date.now() + left * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining <= 0) { window.clearInterval(timer); settle(examMode ? pickedRef.current : null); }
    }, 250);
    return () => window.clearInterval(timer);
    // The timer restarts for each slide; `left` is read only when it (re)starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index, feedback]);

  // While a test is running, a body class lets the stylesheet hide the header and promo banner on phones.
  useEffect(() => {
    if (phase !== 'play') return;
    document.body.classList.add('spot-live');
    return () => document.body.classList.remove('spot-live');
  }, [phase]);

  const q = qs[index];
  const nameOf = (id: string) => specimens.find((s) => s.id === id)!.title[lang];
  // The microscope's "how to recognise it" note, so a wrong answer in the exam review still teaches
  // something instead of only naming the slide.
  const recognizeOf = (id: string) => slideNote(id)?.recognize?.[lang];

  const subjectLabel = subjects.find((s) => s.id === subject)?.[lang] ?? '';
  const modeLabel = examMode ? (ar ? 'امتحان' : 'Exam') : (ar ? 'تدريب' : 'Practice');
  const shareText = ar
    ? `جبت ${score} من ${qs.length} في سبوت تيست ${subjectLabel} على مجهرك. جرّب انت: ${PROD_URL}/spot`
    : `I scored ${score} of ${qs.length} in the ${subjectLabel} spot test on Mijharak. Try it: ${PROD_URL}/spot`;

  async function shareResult() {
    setCardBusy(true); setCardError(false);
    try {
      const blob = await renderResultCard({
        score, total: qs.length, subject: subjectLabel, mode: modeLabel,
        lang, url: `${PROD_URL}/spot`, dark: theme === 'dark',
      });
      const file = new File([blob], 'scilab-spot-result.png', { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], text: shareText, url: `${PROD_URL}/spot` }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
      }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = file.name; a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      setCardSaved(true);
      try { await navigator.clipboard.writeText(shareText); } catch { /* the card alone still works */ }
    } catch { setCardError(true); } finally { setCardBusy(false); }
  }

  return (
    <div className="page page-challenge">
      <div className="eyebrow">{ar ? 'سبوت تيست' : 'SPOT TEST'}</div>
      <h1 className="chal-title">{ar ? 'سبوت تيست زي العملي' : 'Practical spot test'}</h1>
      <p className="chal-lead">{ar ? 'شريحة واحدة في المرة، ووقت محدد لكل شريحة. في الآخر بتشوف نتيجتك وغلطاتك.' : 'One slide at a time, with a timer on each. At the end you see your score and your mistakes.'}</p>

      {phase === 'setup' && (
        <div className="chal-panel spot-setup">
          <p className="chal-hint"><Link to="/notes-quiz">{ar ? 'جرّب اختبار الجمل: أنهي شريحة بتوصفها الجملة؟' : 'Try the sentence quiz: which slide does this sentence describe?'}</Link></p>
          <p className="chal-hint"><Link to="/path">{ar ? 'قبل ما تبدأ: مسار 7 أيام على مادتك كلها' : 'Before you start: a 7-day path over your whole subject'}</Link></p>
          <p className="chal-hint"><Link to="/mock">{ar ? 'أو امتحان شامل بالوقت: 5 شرائح في 5 دقايق' : 'Or a full timed mock: five slides in five minutes'}</Link></p>
          <button className="button button-primary" onClick={quick}>{ar ? 'سبوت سريع: 10 شرائح، 45 ثانية، كل المواد' : 'Quick spotter: 10 slides, 45 s, all subjects'}</button>
          <button className="button button-primary" onClick={mock}>{ar ? 'امتحان عملي تجريبي: 20 شريحة، 45 ثانية، من غير إجابات لحد الآخر' : 'Mock practical: 20 slides, 45 s each, answers only at the end'}</button>
          <h2 className="spot-label">{ar ? 'النمط' : 'Mode'}</h2>
          <div className="spot-chips">
            <button className={!examMode ? 'is-active' : ''} onClick={() => setExamMode(false)}>{ar ? 'تدريب (الإجابة بعد كل شريحة)' : 'Practice (answer after each slide)'}</button>
            <button className={examMode ? 'is-active' : ''} onClick={() => setExamMode(true)}>{ar ? 'امتحان (الإجابات في الآخر)' : 'Exam (answers at the end)'}</button>
          </div>
          <h2 className="spot-label">{ar ? 'نطاق الأسئلة' : 'Question scope'}</h2>
          <SyllabusScopePicker scope={scope} onChange={setScope} compact />
          <h2 className="spot-label">{ar ? 'المادة' : 'Subject'}</h2>
          <div className="spot-chips">{subjects.map((s) => <button key={s.id} className={subject === s.id ? 'is-active' : ''} onClick={() => setSubject(s.id)}>{s[lang]}</button>)}</div>
          <h2 className="spot-label">{ar ? 'الوقت لكل شريحة' : 'Time per slide'}</h2>
          <div className="spot-chips">{SECONDS.map((n) => <button key={n} className={seconds === n ? 'is-active' : ''} onClick={() => setSeconds(n)}>{n}{ar ? ' ث' : 's'}</button>)}</div>
          <h2 className="spot-label">{ar ? 'عدد الشرائح' : 'Number of slides'}</h2>
          <div className="spot-chips">{COUNTS.map((n) => <button key={n} className={count === n ? 'is-active' : ''} onClick={() => setCount(n)}>{n}</button>)}</div>
          <p className="chal-hint">{ar ? `هتتسأل في ${effectiveCount} شريحة.` : `You will get ${effectiveCount} slides.`}</p>
          <button className="button button-primary" onClick={() => start()} disabled={effectiveCount < 1}>{ar ? 'ابدأ' : 'Start'}</button>
        </div>
      )}

      {phase === 'play' && q && (
        <>
          <TestGuardNotice away={guard.away} leaves={guard.leaves} keys={guard.keys} />
          <div className="chal-bar"><span>{left}{ar ? ' ث' : 's'}</span><span>{index + 1} / {qs.length}</span>{examMode ? <span>{ar ? 'نمط الامتحان' : 'Exam mode'}</span> : <span>{ar ? 'صح' : 'Right'} {score}</span>}</div>
          <div className="chal-time"><i style={{ width: `${(left / seconds) * 100}%` }} /></div>
          <div className="chal-photo"><img src={specimenMedia[q.id].src} alt="" /></div>
          <div className="chal-answerbar">
          <div className="chal-options">
            {q.options.map((o) => {
              const state = feedback ? (o === feedback.right ? ' is-right' : o === feedback.chosen ? ' is-wrong' : '') : '';
              return <button key={o} className={`chal-option${state}${examMode && picked === o ? ' is-picked' : ''}`} onClick={() => { if (examMode) { pickedRef.current = o; setPicked(o); } else settle(o); }} disabled={!!feedback}>{o}</button>;
            })}
          </div>
          {examMode && <button className="button button-primary" disabled={!picked} onClick={() => settle(picked)}>{index + 1 >= qs.length ? (ar ? 'سلّم الإجابة وأنهي' : 'Lock answer and finish') : (ar ? 'سلّم الإجابة والتالية' : 'Lock answer, next slide')}</button>}
          {feedback && <button className="button button-primary" autoFocus onClick={next}>{index + 1 >= qs.length ? (ar ? 'شوف النتيجة' : 'See result') : (ar ? 'التالية' : 'Next')}</button>}
          </div>
          {examMode && <p className="chal-hint">{ar ? 'تقدر تغيّر اختيارك قبل ما الوقت يخلص. مفيش رجوع للشريحة اللي فاتت.' : 'You can change your choice until time runs out. You cannot go back to a previous slide.'}</p>}
          {feedback && feedback.chosen === null && <p className="chal-hint">{ar ? 'الوقت خلص.' : 'Time is up.'}</p>}
          {feedback && <ExplainCard id={q.id} lang={lang} />}
          {feedback && feedback.chosen !== feedback.right && <SimilarDrill id={q.id} />}
        </>
      )}

      {phase === 'done' && (
        <>
          <div className="chal-panel">
            <h2>{ar ? `نتيجتك: ${score} من ${qs.length}` : `Your score: ${score} of ${qs.length}`}</h2>
            <p className="chal-hint">{guard.leaves === 0 && guard.keys === 0 ? (ar ? 'ماخرجتش من الصفحة أثناء الاختبار.' : 'You did not leave the page during the test.') : (ar ? `خرجت من الصفحة ${guard.leaves} مرة أثناء الاختبار${guard.keys ? ` وضغطت زرار طباعة الشاشة ${guard.keys} مرة` : ''}.` : `You left the page ${guard.leaves} time${guard.leaves === 1 ? '' : 's'} during the test${guard.keys ? ` and pressed PrintScreen ${guard.keys} time${guard.keys === 1 ? '' : 's'}` : ''}.`)}</p>
            <p className="chal-taunt">{score === qs.length ? (ar ? 'ممتاز، من غير غلطة.' : 'Perfect, no mistakes.') : (ar ? `${qs.length - score} غلطة. راجعها تحت.` : `${qs.length - score} mistakes. Review them below.`)}</p>
            <button className="button button-primary" onClick={shareResult} disabled={cardBusy}>{cardBusy ? (ar ? 'بجهز الكارت…' : 'Preparing card…') : (ar ? 'شارك نتيجتك' : 'Share your score')}</button>
            {cardSaved && <p className="chal-hint">{ar ? 'الكارت اتحمّل والنص اتنسخ. ابعته على واتساب مع الصورة.' : 'Card downloaded and the text copied. Send them together on WhatsApp.'} <a href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">{ar ? 'افتح واتساب' : 'Open WhatsApp'}</a></p>}
            {cardError && <p className="chal-hint">{ar ? 'مش قادر أجهز الكارت. جرب تاني.' : 'Could not prepare the card. Try again.'}</p>}
            <button className="button" onClick={() => start()}>{ar ? 'اختبار جديد' : 'New test'}</button>{' '}
            <button className="button" onClick={() => setPhase('setup')}>{ar ? 'غيّر الإعدادات' : 'Change settings'}</button>{' '}
            {misses.length > 0 && <Link className="button" to={`/study?deck=${misses.map((m) => m.id).join(',')}`}>{ar ? `غلطاتي: ${misses.length} كارت فلاش` : `My mistakes as ${misses.length} flashcards`}</Link>}{' '}
            {misses.length > 0 && <Link className="button" to="/study?scope=weak">{ar ? 'راجعها دلوقتي' : 'Review them now'}</Link>}
          </div>
          {examMode && review.length > 0 && (
            <section className="spot-misses">
              <h2 className="chal-sub">{ar ? 'كل الشرائح' : 'All slides'}</h2>
              <ul>
                {review.map((r, i) => (
                  <li key={r.id}>
                    <img src={specimenMedia[r.id].src.replace('/specimens/', '/specimens/thumbs/')} alt="" width="64" height="55" />
                    <div>
                      <b>{i + 1}. {r.right} {r.chosen === r.right ? '✓' : '✗'}</b>
                      <small>{r.chosen === r.right ? (ar ? 'صح' : 'Correct') : r.chosen ? (ar ? `إجابتك: ${r.chosen}` : `You answered: ${r.chosen}`) : (ar ? 'ما جاوبتش (الوقت خلص)' : 'No answer (time ran out)')}</small>
                      {r.chosen !== r.right && recognizeOf(r.id) && <p className="spot-miss-note"><b>{ar ? 'ازاي تتعرف عليها: ' : 'How to recognize it: '}</b>{recognizeOf(r.id)}</p>}
                      {r.chosen !== r.right && <SimilarDrill id={r.id} />}
                      <Link to={`/microscope?slide=${r.id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!examMode && misses.length > 0 && (
            <section className="spot-misses">
              <h2 className="chal-sub">{ar ? 'غلطاتك' : 'Your mistakes'}</h2>
              <ul>
                {misses.map((m) => (
                  <li key={m.id}>
                    <img src={specimenMedia[m.id].src.replace('/specimens/', '/specimens/thumbs/')} alt="" width="64" height="55" />
                    <div>
                      <b>{nameOf(m.id)}</b>
                      <small>{m.chosen ? (ar ? `إجابتك: ${m.chosen}` : `You answered: ${m.chosen}`) : (ar ? 'ما جاوبتش (الوقت خلص)' : 'No answer (time ran out)')}</small>
                      <Link to={`/microscope?slide=${m.id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
