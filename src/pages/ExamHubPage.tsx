import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { examApi, getExamToken, setExamToken, type Account, type Question, type QuizCard, type ResultRow } from '../lib/examApi';
import { checkExtension, type GateState } from '../lib/extensionGate';
import { buildQuestions, slideChoices } from '../lib/examQuestions';
import { buildXlsx, downloadBlob } from '../lib/xlsx';

// The exam room: one page for both sides. A student sees the quizzes a doctor opened and takes one with
// the password the doctor gave out. A doctor builds a quiz from the slides, opens it, reads the results
// and exports them. The role comes from the server on every load; nothing here decides it.
export function ExamHubPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [quizzes, setQuizzes] = useState<QuizCard[]>([]);

  const refresh = useCallback(async () => {
    const { quizzes: list } = await examApi.quizzes();
    setQuizzes(list);
  }, []);

  useEffect(() => {
    if (!getExamToken()) { setChecking(false); return; }
    examApi.me()
      .then(async ({ account: me }) => { setAccount(me); await refresh(); })
      .catch(() => setExamToken(null))
      .finally(() => setChecking(false));
  }, [refresh]);

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const res = mode === 'register' ? await examApi.register(email, password) : await examApi.login(email, password);
      setExamToken(res.token);
      setAccount(res.account);
      setPassword('');
      await refresh();
    } catch (err) {
      const code = (err as { code?: string }).code ?? '';
      setMsg(
        code === 'email_taken' ? (ar ? 'الإيميل ده متسجل قبل كده. جرّب تدخل.' : 'That email is already registered. Try signing in.')
          : code === 'bad_login' ? (ar ? 'الإيميل أو الباسورد غلط.' : 'Wrong email or password.')
            : code === 'short_password' ? (ar ? 'الباسورد لازم ٨ حروف على الأقل.' : 'The password needs at least 8 characters.')
              : code === 'bad_email' ? (ar ? 'اكتب إيميل صحيح.' : 'Enter a valid email.')
                : code === 'rate_limited' ? (ar ? 'محاولات كتير. استنى شوية.' : 'Too many tries. Wait a moment.')
                  : (ar ? 'مفيش اتصال. جرّب تاني.' : 'No connection. Try again.'),
      );
    } finally { setBusy(false); }
  }

  async function signOut() {
    await examApi.logout().catch(() => undefined);
    setExamToken(null); setAccount(null); setQuizzes([]);
  }

  if (checking) return <div className="page"><p className="study-empty">{ar ? 'بنجهز الامتحانات…' : 'Loading the exam room…'}</p></div>;

  return (
    <div className="page page-exam">
      <div className="eyebrow">{ar ? 'امتحانات الكلية' : 'FACULTY EXAMS'}</div>
      <h1 className="study-title">{ar ? 'امتحان بكود من الدكتور' : 'An exam with your doctor’s code'}</h1>
      <p className="study-lead">{ar
        ? 'الدكتور بيعمل الكويز من الشرايح وبيحدد باسورد الدخول بنفسه. الطالب بيكتب الباسورد، بيمتحن مرة واحدة، وبيتسلم. النتيجة بتروح للدكتور بس.'
        : 'A doctor builds a quiz from the slides and sets its entry password. A student types the password, takes it once and hands it in. The result goes to the doctor only.'}</p>

      {!account ? (
        <section className="exam-card">
          <div className="exam-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'register'} className={`exam-tab${mode === 'register' ? ' is-active' : ''}`} onClick={() => { setMode('register'); setMsg(''); }}>{ar ? 'تسجيل جديد' : 'Sign up'}</button>
            <button type="button" role="tab" aria-selected={mode === 'login'} className={`exam-tab${mode === 'login' ? ' is-active' : ''}`} onClick={() => { setMode('login'); setMsg(''); }}>{ar ? 'دخول' : 'Sign in'}</button>
          </div>
          <form className="exam-form" onSubmit={signIn}>
            <label><span>{ar ? 'الإيميل' : 'Email'}</span><input type="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoComplete="email" /></label>
            <label><span>{ar ? 'الباسورد' : 'Password'}</span><input type="password" dir="ltr" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></label>
            <button className="button button-primary" type="submit" disabled={busy}>{busy ? (ar ? 'لحظة…' : 'One moment…') : mode === 'register' ? (ar ? 'سجّل' : 'Create the account') : (ar ? 'ادخل' : 'Sign in')}</button>
          </form>
          <p className="exam-hint">{ar
            ? 'أي حساب جديد بيتسجل طالب. الدكتور بيتعمل من لوحة صاحب الموقع لما يقول.'
            : 'Every new account starts as a student. A doctor account is made from the owner’s dashboard when they ask for it.'}</p>
          {msg && <p className="exam-msg" role="alert">{msg}</p>}
        </section>
      ) : account.role === 'doctor' ? (
        <DoctorRoom account={account} quizzes={quizzes} refresh={refresh} onSignOut={signOut} ar={ar} />
      ) : (
        <StudentRoom account={account} quizzes={quizzes} refresh={refresh} onSignOut={signOut} ar={ar} />
      )}
    </div>
  );
}

function StudentRoom({ account, quizzes, refresh, onSignOut, ar }: { account: Account; quizzes: QuizCard[]; refresh: () => Promise<void>; onSignOut: () => void; ar: boolean }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [gate, setGate] = useState<GateState | null>(null);
  const [paper, setPaper] = useState<{ attempt: string; title: string; seconds: number; questions: Question[] } | null>(null);
  const [answers, setAnswers] = useState<(string | null)[]>([]);
  const [index, setIndex] = useState(0);
  const [left, setLeft] = useState(0);
  const [done, setDone] = useState<{ score: number; total: number } | null>(null);
  const events = useRef({ tab: 0, fullscreen: 0 });
  const deadline = useRef(0);

  // One question per screen, a clock that belongs to the attempt, and the paper locked against copying.
  // Screenshots cannot be blocked from a page, so the student's own email is watermarked across the paper
  // instead: a leaked picture says who took it.
  useEffect(() => {
    if (!paper) return;
    const block = (e: Event) => e.preventDefault();
    const keys = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && ['c', 'v', 'x', 'a', 'p', 's'].includes(e.key.toLowerCase())) e.preventDefault();
    };
    document.addEventListener('copy', block);
    document.addEventListener('cut', block);
    document.addEventListener('paste', block);
    document.addEventListener('contextmenu', block);
    document.addEventListener('keydown', keys);
    const timer = window.setInterval(() => setLeft(Math.max(0, Math.round((deadline.current - Date.now()) / 1000))), 500);
    return () => {
      document.removeEventListener('copy', block);
      document.removeEventListener('cut', block);
      document.removeEventListener('paste', block);
      document.removeEventListener('contextmenu', block);
      document.removeEventListener('keydown', keys);
      window.clearInterval(timer);
    };
  }, [paper]);

  useEffect(() => {
    if (!paper) return;
    const onHidden = () => { if (document.visibilityState === 'hidden') events.current.tab += 1; };
    const onFullscreen = () => { if (!document.fullscreenElement) events.current.fullscreen += 1; };
    document.addEventListener('visibilitychange', onHidden);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [paper]);

  async function start(quiz: QuizCard) {
    setErr(''); setBusy(true);
    try {
      const state = await checkExtension();
      setGate(state);
      if (state !== 'ready') { setBusy(false); return; }
      const res = await examApi.start(quiz.id, code);
      setPaper({ attempt: res.attempt, title: res.title, seconds: res.seconds, questions: res.questions });
      setAnswers(res.questions.map(() => null));
      setIndex(0);
      deadline.current = Date.now() + res.seconds * 1000;
      setLeft(res.seconds);
      setCode('');
      events.current = { tab: 0, fullscreen: 0 };
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } catch (e) {
      const c = (e as { code?: string }).code ?? '';
      setErr(c === 'bad_quiz_password' ? (ar ? 'باسورد الكود غلط.' : 'That quiz code is wrong.')
        : c === 'already_taken' ? (ar ? 'انت امتحنت الكويز ده خلاص. الدكتور بس اللي يفتحه تاني.' : 'You already took this quiz. Only the doctor can reopen it.')
          : c === 'closed' ? (ar ? 'الكويز ده مقفول دلوقتي.' : 'This quiz is closed now.')
            : (ar ? 'مفيش اتصال. جرّب تاني.' : 'No connection. Try again.'));
    } finally { setBusy(false); }
  }

  async function submit() {
    if (!paper) return;
    setBusy(true); setErr('');
    try {
      const res = await examApi.submit(paper.attempt, answers, events.current);
      setDone({ score: res.score, total: res.total });
      setPaper(null);
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => undefined);
      await refresh();
    } catch {
      setErr(ar ? 'مش قادر أسلّم. جرّب تاني.' : 'Could not hand it in. Try again.');
    } finally { setBusy(false); }
  }

  if (paper) {
    const answered = answers.filter((a) => a !== null).length;
    const question = paper.questions[index];
    const clock = `${String(Math.floor(left / 60)).padStart(2, '0')}:${String(left % 60).padStart(2, '0')}`;
    return (
      <section className="exam-paper">
        <div className="exam-watermark" aria-hidden="true">
          {Array.from({ length: 24 }, (_, i) => <span key={i}>{account.email}</span>)}
        </div>
        <div className="exam-paper-head">
          <b>{paper.title}</b>
          <span className="exam-clock" role="timer" aria-live="off">{clock}</span>
        </div>
        <div className="exam-progress">{index + 1} / {paper.questions.length} · {answered} {ar ? 'متجاوب' : 'answered'}</div>
        <article className="exam-q" key={question.n}>
          <p className="exam-q-prompt"><b>{question.n}.</b> {question.prompt}</p>
          <div className="chal-options">
            {question.options.map((option) => (
              <button
                key={option}
                type="button"
                className={`chal-option${answers[index] === option ? ' is-picked' : ''}`}
                onClick={() => setAnswers((prev) => prev.map((a, idx) => (idx === index ? option : a)))}
              >{option}</button>
            ))}
          </div>
        </article>
        <div className="exam-nav">
          <button className="button" type="button" disabled={index === 0} onClick={() => setIndex((i) => Math.max(0, i - 1))}>{ar ? 'اللي فات' : 'Back'}</button>
          {index < paper.questions.length - 1
            ? <button className="button button-primary" type="button" onClick={() => setIndex((i) => Math.min(paper.questions.length - 1, i + 1))}>{ar ? 'التالي' : 'Next'}</button>
            : <button className="button button-primary" type="button" disabled={busy || answered < paper.questions.length} onClick={submit}>{ar ? 'سلّم الورقة' : 'Hand in'}</button>}
        </div>
        <p className="exam-hint">{ar ? 'الكوبي واللصق والقائمة اليمين مقفولين. الخروج من الشاشة الكاملة أو تغيير التاب بيتسجل في ورقتك كملاحظة للدكتور، ومش بيقفل الامتحان.' : 'Copy, paste and the right-click menu are off. Leaving full screen or switching tabs is noted on your paper for the doctor; it does not lock you out.'}</p>
        {err && <p className="exam-msg" role="alert">{err}</p>}
      </section>
    );
  }

  return (
    <section className="exam-room">
      <div className="exam-who">
        <span>{account.email}</span>
        <button type="button" className="link-button" onClick={onSignOut}>{ar ? 'خروج' : 'Sign out'}</button>
      </div>

      {done && <p className="exam-done" role="status">{ar ? `تم التسليم. نتيجتك ${done.score} من ${done.total}.` : `Handed in. Your score: ${done.score} of ${done.total}.`}</p>}

      {quizzes.length === 0 ? (
        <p className="study-empty">{ar ? 'مفيش امتحانات مفتوحة دلوقتي. لما الدكتور يفتح كويز هتلاقيه هنا.' : 'No open exams right now. When a doctor opens a quiz it appears here.'}</p>
      ) : quizzes.map((quiz) => (
        <article className="exam-card" key={quiz.id}>
          <div className="exam-card-head">
            <b>{quiz.title}</b>
            <span>{ar ? `${quiz.count} سؤال` : `${quiz.count} questions`}</span>
          </div>
          {quiz.taken ? <p className="exam-hint">{ar ? 'انت سلمت الكويز ده.' : 'You have handed this one in.'}</p> : openId === quiz.id ? (
            <div className="exam-join">
              <input type="text" value={code} onChange={(e) => setCode(e.target.value)} placeholder={ar ? 'باسورد الكويز من الدكتور' : 'The quiz code from your doctor'} dir="ltr" />
              <button className="button button-primary" type="button" disabled={busy || !code} onClick={() => start(quiz)}>{ar ? 'ابدأ' : 'Start'}</button>
              <button className="button" type="button" onClick={() => { setOpenId(null); setErr(''); setGate(null); }}>{ar ? 'إلغاء' : 'Cancel'}</button>
            </div>
          ) : (
            <button className="button" type="button" onClick={() => { setOpenId(quiz.id); setErr(''); setGate(null); }}>{ar ? 'ادخل بكود' : 'Enter the code'}</button>
          )}
        </article>
      ))}

      {gate === 'missing' && (
        <div className="exam-gate" role="alert">
          <b>{ar ? 'لازم تثبّت إضافة الامتحان الأول.' : 'Install the exam extension first.'}</b>
          <p>{ar ? 'الامتحان مش هيفتح من غير الإضافة. نزّلها من صفحة الإضافة عند صاحب الموقع، وفعّلها في كروم، وبعدها ارجع هنا وابدأ تاني.' : 'The exam will not open without it. Install the extension from the owner’s extension page, switch it on in Chrome, then come back and start again.'}</p>
        </div>
      )}
      {gate === 'stale' && (
        <div className="exam-gate" role="alert">
          <b>{ar ? 'الإضافة موجودة بس قديمة.' : 'The extension is there but out of date.'}</b>
          <p>{ar ? 'حدّثها لآخر نسخة من صفحة الإضافة وبعدها ابدأ.' : 'Update it to the latest version from the extension page, then start again.'}</p>
        </div>
      )}
      {err && <p className="exam-msg" role="alert">{err}</p>}
    </section>
  );
}

// What the doctor reads on a row: the tab and full-screen events are a note, never a lock-out.
function noteFor(row: ResultRow, ar: boolean): string {
  const bits: string[] = [];
  if (row.tabSwitches) bits.push(ar ? `خرج من التاب ${row.tabSwitches} مرة` : `left the tab ${row.tabSwitches}×`);
  if (row.fullscreenExits) bits.push(ar ? `خرج من الشاشة الكاملة ${row.fullscreenExits} مرة` : `left full screen ${row.fullscreenExits}×`);
  if (row.late) bits.push(ar ? 'سلّم بعد الوقت' : 'handed in late');
  return bits.length ? bits.join(' · ') : (ar ? 'مفيش ملاحظات' : 'nothing to note');
}

function DoctorRoom({ account, quizzes, refresh, onSignOut, ar }: { account: Account; quizzes: QuizCard[]; refresh: () => Promise<void>; onSignOut: () => void; ar: boolean }) {
  const choices = useMemo(() => slideChoices(ar ? 'ar' : 'en'), [ar]);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(15);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<{ quiz: QuizCard; rows: ResultRow[] } | null>(null);

  const shown = choices.filter((c) => !search || c.title.toLowerCase().includes(search.toLowerCase())).slice(0, 60);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const questions = buildQuestions(picked, ar ? 'ar' : 'en');
      if (questions.length === 0) { setMsg(ar ? 'الشرائح اللي اخترتها ملهاش ملاحظات كفاية. اختار غيرها.' : 'The slides you picked have no study notes to ask from. Pick others.'); return; }
      await examApi.create(title.trim(), code, Math.max(1, Math.min(120, minutes)) * 60, questions);
      setTitle(''); setCode(''); setPicked([]);
      setMsg(ar ? `الكويز اتفتح للطلبة · ${questions.length} سؤال.` : `Quiz open to students · ${questions.length} questions.`);
      await refresh();
    } catch (err) {
      const c = (err as { code?: string }).code ?? '';
      setMsg(c === 'short_password' ? (ar ? 'باسورد الكويز لازم ٨ حروف على الأقل.' : 'The quiz code needs at least 8 characters.') : (ar ? 'مش قادر أفتح الكويز. جرّب تاني.' : 'Could not open the quiz. Try again.'));
    } finally { setBusy(false); }
  }

  async function results(quiz: QuizCard) {
    const res = await examApi.results(quiz.id).catch(() => null);
    if (res) setOpen({ quiz: res.quiz, rows: res.results });
  }

  function exportXlsx(quiz: QuizCard, rows: ResultRow[]) {
    const sheet = [
      [ar ? 'الإيميل' : 'Email', ar ? 'الدرجة' : 'Score', ar ? 'من' : 'Out of', ar ? 'خروج من الشاشة' : 'Full-screen exits', ar ? 'تغيير تاب' : 'Tab switches', ar ? 'وقت التسليم' : 'Handed in'],
      ...rows.map((r) => [r.email, r.score, r.total, r.fullscreenExits, r.tabSwitches, new Date(r.submitted).toISOString().slice(0, 16).replace('T', ' ')]),
    ];
    downloadBlob(buildXlsx(quiz.title.slice(0, 28) || 'results', sheet), `${(quiz.title || 'quiz').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'quiz'}-results.xlsx`);
  }

  return (
    <section className="exam-room">
      <div className="exam-who">
        <span>{account.email} · {ar ? 'دكتور' : 'doctor'}</span>
        <button type="button" className="link-button" onClick={onSignOut}>{ar ? 'خروج' : 'Sign out'}</button>
      </div>

      <form className="exam-card" onSubmit={create}>
        <h2 className="chal-sub">{ar ? 'كويز جديد' : 'A new quiz'}</h2>
        <div className="exam-form">
          <label><span>{ar ? 'اسم الكويز' : 'Quiz name'}</span><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} placeholder={ar ? 'عملي الأنسجة — الأسبوع الرابع' : 'Histology practical — week four'} /></label>
          <label><span>{ar ? 'باسورد الدخول (انت اللي بتكتبه)' : 'Entry password (you type it)'}</span><input value={code} onChange={(e) => setCode(e.target.value)} required minLength={8} dir="ltr" autoComplete="new-password" placeholder={ar ? '٨ حروف على الأقل' : 'At least 8 characters'} /></label>
          <label><span>{ar ? 'مدة الامتحان (دقايق)' : 'Time limit (minutes)'}</span><input type="number" min={1} max={120} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} dir="ltr" /></label>
        </div>
        <p className="exam-hint">{ar ? 'الباسورد بيتخزن مشفّر ومش بيظهر لحد تاني، ولا حتى ليك بعد كده. لو نسيته، اعمل كويز جديد بباسورد جديد.' : 'The password is stored hashed and shown to nobody else, not even you afterwards. If you lose it, open a new quiz with a new one.'}</p>
        <input className="exam-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ar ? 'دوّر على شريحة' : 'Search slides'} />
        <div className="exam-picks">
          {shown.map((slide) => {
            const on = picked.includes(slide.id);
            return (
              <button
                type="button"
                key={slide.id}
                className={`exam-pick${on ? ' is-picked' : ''}`}
                aria-pressed={on}
                onClick={() => setPicked((prev) => (on ? prev.filter((id) => id !== slide.id) : [...prev, slide.id]))}
              >{slide.title}</button>
            );
          })}
        </div>
        <p className="exam-hint">{ar ? `${picked.length} شريحة مختارة · كل شريحة بتعمل سؤال من ملاحظة المذاكرة بتاعتها.` : `${picked.length} slides picked · each one becomes a question from its study note.`}</p>
        <button className="button button-primary" type="submit" disabled={busy || !title.trim() || code.length < 8 || picked.length === 0}>{busy ? (ar ? 'بجهز…' : 'Building…') : (ar ? 'افتح الكويز للطلبة' : 'Open the quiz to students')}</button>
        {msg && <p className="exam-msg" role="status">{msg}</p>}
      </form>

      <h2 className="chal-sub">{ar ? 'كويزاتك' : 'Your quizzes'}</h2>
      {quizzes.length === 0 ? <p className="study-empty">{ar ? 'لسه مفيش كويزات.' : 'No quizzes yet.'}</p> : quizzes.map((quiz) => (
        <article className="exam-card" key={quiz.id}>
          <div className="exam-card-head">
            <b>{quiz.title}</b>
            <span>{quiz.count} · {quiz.attempts ?? 0} {ar ? 'تسليم' : 'handed in'}</span>
          </div>
          <div className="exam-actions">
            <button className="button" type="button" onClick={() => results(quiz)}>{ar ? 'النتايج' : 'Results'}</button>
            <button className="button" type="button" onClick={async () => { await examApi.state(quiz.id, { open: !quiz.open }); await refresh(); }}>{quiz.open ? (ar ? 'اقفل الكويز' : 'Close it') : (ar ? 'افتحه' : 'Open it')}</button>
            <button className="button" type="button" onClick={async () => { await examApi.state(quiz.id, { reopen: true }); await refresh(); }}>{ar ? 'محاولة تانية للكل' : 'Let everyone try again'}</button>
          </div>
        </article>
      ))}

      {open && (
        <section className="exam-card">
          <div className="exam-card-head">
            <b>{open.quiz.title}</b>
            <button type="button" className="link-button" onClick={() => setOpen(null)}>{ar ? 'اقفل' : 'Close'}</button>
          </div>
          {open.rows.length === 0 ? <p className="study-empty">{ar ? 'مفيش تسليمات لسه.' : 'No submissions yet.'}</p> : (
            <>
              <table className="exam-table">
                <thead><tr><th>{ar ? 'الإيميل' : 'Email'}</th><th>{ar ? 'الدرجة' : 'Score'}</th><th>{ar ? 'ملاحظة' : 'Note'}</th></tr></thead>
                <tbody>
                  {open.rows.map((row) => (
                    <tr key={`${row.email}-${row.submitted}`}>
                      <td dir="ltr">{row.email}</td>
                      <td>{row.score} / {row.total}</td>
                      <td>{noteFor(row, ar)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className="button" type="button" onClick={() => exportXlsx(open.quiz, open.rows)}>{ar ? 'نزّل Excel' : 'Download Excel'}</button>
            </>
          )}
        </section>
      )}
    </section>
  );
}
