import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { recordResult } from '../data/flashcards';
import { readProgress, recordAnswer, saveProgress } from '../data/examProgress';
import { ExplainCard, slideNote } from '../components/ExplainCard';
import { SyllabusScopePicker } from '../components/SyllabusScopePicker';
import { SimilarDrill } from '../components/SimilarDrill';
import { readScope, scopeIds, type Scope } from '../lib/syllabusScope';

// A full timed mock, the shape of a practical: five slides, five minutes for the whole paper, mixed
// question types, and one score at the end. Everything it asks comes from the site's own slide data:
// the picture and its name, the subject it belongs to, and the microscope note on how to recognise it.
const TOTAL_SECONDS = 300;
const COUNT = 5;
const SUBJECTS: { id: DepartmentId; en: string; ar: string }[] = [
  { id: 'histology', en: 'Tissues', ar: 'الأنسجة' },
  { id: 'hematology', en: 'Blood cells', ar: 'خلايا الدم' },
  { id: 'microbiology', en: 'Microorganisms', ar: 'كائنات دقيقة' },
  { id: 'parasitology', en: 'Parasitology', ar: 'طفيليات' },
  { id: 'botany', en: 'Plant slides', ar: 'شرائح نباتية' },
  { id: 'zoology', en: 'Zoology', ar: 'علم الحيوان' },
  { id: 'aquatic-life', en: 'Freshwater life', ar: 'كائنات المياه العذبة' },
  { id: 'genetics', en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' },
];

type Kind = 'name' | 'subject' | 'note';
type Q = { kind: Kind; id: string; options: string[]; prompt: string };
type Answer = { q: Q; chosen: string | null; right: string };

const shuffle = <T,>(items: T[]): T[] => {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

function build(pool: typeof specimens, lang: 'en' | 'ar'): Q[] {
  const name = (s: { title: { en: string; ar: string } }) => s.title[lang];
  const withPhoto = pool.filter((s) => specimenMedia[s.id]);
  const seen = new Set<string>();
  const picks = shuffle(withPhoto).filter((s) => { const n = name(s); if (seen.has(n)) return false; seen.add(n); return true; }).slice(0, COUNT);
  const kinds: Kind[] = ['name', 'subject', 'name', 'note', 'name'];
  return picks.map((target, index) => {
    const wanted = kinds[index % kinds.length];
    const note = slideNote(target.id)?.recognize?.[lang];
    const kind: Kind = wanted === 'note' && !note ? 'name' : wanted === 'subject' && pool.filter((s) => s.department !== target.department).length < 3 ? 'name' : wanted;
    if (kind === 'subject') {
      const others = shuffle(SUBJECTS.filter((d) => d.id !== target.department && withPhoto.some((s) => s.department === d.id))).slice(0, 3);
      const right = SUBJECTS.find((d) => d.id === target.department)!;
      return { kind, id: target.id, prompt: lang === 'ar' ? 'الشريحة دي من أنهي مادة؟' : 'Which subject is this slide from?', options: shuffle([right[lang], ...others.map((d) => d[lang])]) };
    }
    if (kind === 'note') {
      const others = shuffle(pool.filter((s) => name(s) !== name(target))).slice(0, 3);
      const names = new Set<string>([name(target)]);
      for (const o of others) { if (names.size >= 4) break; names.add(name(o)); }
      return { kind, id: target.id, prompt: lang === 'ar' ? 'أنهي شريحة بيوصفها النص ده؟' : 'Which slide does this describe?', options: shuffle([...names]) };
    }
    const same = pool.filter((s) => s.department === target.department && name(s) !== name(target));
    const names = new Set<string>([name(target)]);
    for (const s of shuffle(same)) { if (names.size >= 4) break; names.add(name(s)); }
    for (const s of shuffle(pool.filter((s) => name(s) !== name(target)))) { if (names.size >= 4) break; names.add(name(s)); }
    return { kind, id: target.id, prompt: lang === 'ar' ? 'إيه اسم الشريحة دي؟' : 'What is this slide?', options: shuffle([...names]) };
  });
}

export function MockPage() {
  const { locale } = usePreferences();
  const lang = locale;
  const ar = lang === 'ar';
  const [scope, setScope] = useState<Scope>(readScope);
  const [phase, setPhase] = useState<'setup' | 'play' | 'done'>('setup');
  const [qs, setQs] = useState<Q[]>([]);
  const [index, setIndex] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [left, setLeft] = useState(TOTAL_SECONDS);
  const finished = useRef(false);
  const [params] = useSearchParams();
  // A challenge from a friend carries its five slides and their score, so both players answer the same
  // paper on their own devices with no account and no server.
  const challengeIds = useMemo(() => (params.get('q') ?? '').split(',').map((id) => id.trim()).filter((id) => specimens.some((s) => s.id === id && specimenMedia[s.id])).slice(0, COUNT), [params]);
  const rivalScore = params.get('s') !== null ? Number(params.get('s')) : null;
  const rivalName = params.get('n') ? Number(params.get('n')) : null;
  const [copied, setCopied] = useState(false);

  const pool = useMemo(() => {
    const ids = scopeIds(scope);
    const list = ids ? specimens.filter((s) => ids.has(s.id)) : specimens;
    return list.filter((s) => specimenMedia[s.id]);
  }, [scope]);

  const nameOf = (id: string) => specimens.find((s) => s.id === id)!.title[lang];
  const rightAnswer = (q: Q) => q.kind === 'subject' ? (SUBJECTS.find((d) => d.id === specimens.find((s) => s.id === q.id)!.department)?.[lang] ?? '') : nameOf(q.id);

  function start() {
    const fixed = challengeIds.length === COUNT ? challengeIds : null;
    if (!fixed && pool.length < COUNT) return;
    finished.current = false;
    setQs(fixed ? build(specimens.filter((s) => fixed.includes(s.id)), lang) : build(pool, lang));
    setIndex(0); setChosen(null); setAnswers([]); setLeft(TOTAL_SECONDS); setPhase('play');
  }

  // The link a friend opens: the same five slides, and this player's score to beat.
  function shareChallenge() {
    const ids = qs.map((q) => q.id).join(',');
    const url = `${window.location.origin}/mock?q=${ids}&s=${score}&n=${answers.length}`;
    const text = ar ? `جبت ${score} من ${answers.length} في الامتحان الشامل على مجهرك. نفس الأسئلة ونفس الوقت: ${url}` : `I scored ${score} of ${answers.length} in the full mock on Mijharak. Same questions, same clock: ${url}`;
    void navigator.clipboard?.writeText(text).then(() => setCopied(true)).catch(() => setCopied(false));
  }

  function commit(q: Q, pick: string | null) {
    const right = rightAnswer(q);
    const ok = pick === right;
    recordResult(q.id, ok);
    saveProgress(recordAnswer(readProgress(), q.id, ok));
    const next = [...answers, { q, chosen: pick, right }];
    setAnswers(next); setChosen(null);
    if (index + 1 >= qs.length) { setPhase('done'); finished.current = true; return; }
    setIndex(index + 1);
  }

  // One clock for the whole paper, not one per slide.
  useEffect(() => {
    if (phase !== 'play') return;
    const end = Date.now() + left * 1000;
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setLeft(remaining);
      if (remaining <= 0) {
        window.clearInterval(timer);
        if (!finished.current) {
          const rest = answers.length;
          const unanswered = qs.slice(rest).map((q) => ({ q, chosen: null, right: rightAnswer(q) }));
          setAnswers([...answers, ...unanswered]);
          setPhase('done');
          finished.current = true;
        }
      }
    }, 250);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, index]);

  const score = answers.filter((a) => a.chosen === a.right).length;
  const missed = answers.filter((a) => a.chosen !== a.right).map((a) => a.q.id);
  const clock = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
  const q = qs[index];

  return (
    <div className="page page-challenge">
      <div className="eyebrow">{ar ? 'امتحان شامل' : 'FULL MOCK'}</div>
      <h1 className="chal-title">{ar ? 'امتحان عملي شامل بالوقت' : 'A full timed practical'}</h1>
      <p className="chal-lead">{ar ? 'خمس شرائح، خمس دقايق للورقة كلها، أنواع أسئلة مختلفة، ونتيجة واحدة في الآخر.' : 'Five slides, five minutes for the whole paper, mixed question types, one score at the end.'}</p>

      {phase === 'setup' && (
        <div className="chal-panel">
          {challengeIds.length === COUNT ? (
            <p className="chal-hint"><b>{ar ? 'تحدي من صاحبك' : 'A challenge from a friend'}</b>{rivalScore !== null ? (ar ? ` · جاب ${rivalScore} من ${rivalName ?? COUNT}` : ` · they scored ${rivalScore} of ${rivalName ?? COUNT}`) : ''}</p>
          ) : (
            <p className="chal-hint">{ar ? `الأسئلة من ${pool.length} شريحة حسب نطاقك. محتاج ${COUNT} على الأقل.` : `The questions come from ${pool.length} slides in your scope. At least ${COUNT} are needed.`}</p>
          )}
          <SyllabusScopePicker scope={scope} onChange={setScope} compact />
          <button className="button button-primary" onClick={start} disabled={challengeIds.length !== COUNT && pool.length < COUNT}>{ar ? 'ابدأ الامتحان (5 دقايق)' : 'Start the mock (5 minutes)'}</button>
          <p className="chal-hint"><Link to="/spot">{ar ? 'عايز تدريب بدون وقت؟ سبوت تيست' : 'Want practice without a clock? The spot test'}</Link></p>
        </div>
      )}

      {phase === 'play' && q && (
        <>
          <div className="chal-bar"><span>{clock}</span><span>{index + 1} / {qs.length}</span><span>{ar ? 'صح' : 'Right'} {answers.filter((a) => a.chosen === a.right).length}</span></div>
          <div className="chal-time"><i style={{ width: `${(left / TOTAL_SECONDS) * 100}%` }} /></div>
          {q.kind !== 'note' && <div className="chal-photo"><img src={specimenMedia[q.id].src} alt="" /></div>}
          <p className="mock-prompt">{q.prompt}</p>
          {q.kind === 'note' && <blockquote className="mock-note">{slideNote(q.id)?.recognize?.[lang]}</blockquote>}
          <div className="chal-options">
            {q.options.map((o) => (
              <button key={o} className={`chal-option${chosen === o ? ' is-picked' : ''}`} onClick={() => setChosen(o)}>{o}</button>
            ))}
          </div>
          <button className="button button-primary" disabled={!chosen} onClick={() => commit(q, chosen)}>{index + 1 >= qs.length ? (ar ? 'سلّم الورقة' : 'Hand in') : (ar ? 'التالي' : 'Next')}</button>
          <p className="chal-hint">{ar ? 'مفيش إجابة صح أو غلط بتظهر أثناء الامتحان؛ النتيجة في الآخر.' : 'No right or wrong shows during the mock; the score comes at the end.'}</p>
        </>
      )}

      {phase === 'done' && (
        <>
          <div className="chal-panel">
            <h2>{ar ? `نتيجتك: ${score} من ${answers.length}` : `Your score: ${score} of ${answers.length}`}</h2>
            <p className="chal-taunt">{score === answers.length ? (ar ? 'كل حاجة صح.' : 'All correct.') : (ar ? `${answers.length - score} غلطة. راجعها تحت.` : `${answers.length - score} wrong. Review them below.`)}</p>
            {rivalScore !== null && <p className="mock-rival">{score > rivalScore ? (ar ? `كسبت صاحبك: ${score} مقابل ${rivalScore}.` : `You beat them: ${score} to ${rivalScore}.`) : score === rivalScore ? (ar ? `تعادل: ${score} لكل واحد.` : `A draw: ${score} each.`) : (ar ? `صاحبك جاب ${rivalScore} وانت ${score}.` : `They scored ${rivalScore}, you scored ${score}.`)}</p>}
            <button className="button" onClick={shareChallenge}>{copied ? (ar ? 'اتنسخ اللينك' : 'Link copied') : (ar ? 'تحدَّ صاحبك' : 'Challenge a friend')}</button>{' '}
            <button className="button button-primary" onClick={start}>{ar ? 'امتحان تاني' : 'Another mock'}</button>{' '}
            <button className="button" onClick={() => setPhase('setup')}>{ar ? 'غيّر النطاق' : 'Change the scope'}</button>{' '}
            {missed.length > 0 && <Link className="button" to={`/study?deck=${missed.join(',')}`}>{ar ? `غلطاتي: ${missed.length} كارت فلاش` : `My mistakes as ${missed.length} flashcards`}</Link>}
          </div>
          <section className="spot-misses">
            <h2 className="chal-sub">{ar ? 'كل الأسئلة' : 'Every question'}</h2>
            <ul>
              {answers.map((a, i) => (
                <li key={a.q.id}>
                  <img src={specimenMedia[a.q.id].src.replace('/specimens/', '/specimens/thumbs/')} alt="" width="64" height="55" />
                  <div>
                    <b>{i + 1}. {a.right} {a.chosen === a.right ? '✓' : '✗'}</b>
                    <small>{a.chosen === a.right ? (ar ? 'صح' : 'Correct') : a.chosen ? (ar ? `إجابتك: ${a.chosen}` : `You answered: ${a.chosen}`) : (ar ? 'ما جاوبتش (الوقت خلص)' : 'No answer (time ran out)')}</small>
                    {a.chosen !== a.right && slideNote(a.q.id)?.recognize?.[lang] && <p className="spot-miss-note"><b>{ar ? 'ازاي تتعرف عليها: ' : 'How to recognize it: '}</b>{slideNote(a.q.id)!.recognize![lang]}</p>}
                    {a.chosen !== a.right && <SimilarDrill id={a.q.id} />}
                    <Link to={`/microscope?slide=${a.q.id}`}>{ar ? 'افتحها في الميكروسكوب' : 'Open in the microscope'}</Link>
                  </div>
                </li>
              ))}
            </ul>
          </section>
          {answers.filter((a) => a.chosen !== a.right).slice(0, 2).map((a) => <ExplainCard key={a.q.id} id={a.q.id} lang={lang} />)}
        </>
      )}
    </div>
  );
}
