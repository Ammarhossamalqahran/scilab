import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { examApi, type Account, type Question, type QuizCard, type QuizFull, type ResultRow } from '../lib/examApi';
import { GoogleButton } from '../components/GoogleButton';
import { MsButton } from '../components/MsButton';
import { signOutDevice } from '../lib/google';
import { checkExtension, waitForExtension, signChallenge, webrtcAddresses, onExtensionEvent, EXTENSION_INSTALL_URL, type GateState } from '../lib/extensionGate';
import { slideChoices } from '../lib/examQuestions';
import { specimenMedia } from '../data/specimenMedia';
import { buildXlsx, downloadBlob } from '../lib/xlsx';

// The exam room: one page for both sides. A student sees the quizzes a doctor opened and takes one with
// the password the doctor gave out. A doctor builds a quiz from the slides, opens it, reads the results
// and exports them. The role comes from the server on every load; nothing here decides it.
export function ExamHubPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [account, setAccount] = useState<Account | null>(null);
  const [checking, setChecking] = useState(true);
  const [msg] = useState('');
  const [quizzes, setQuizzes] = useState<QuizCard[]>([]);

  const refresh = useCallback(async () => {
    const { quizzes: list } = await examApi.quizzes();
    setQuizzes(list);
  }, []);

  useEffect(() => {
    // The site session is the exam identity: if there is one, the exam room knows who this is.
    examApi.me()
      .then(async ({ account: me }) => { setAccount(me); await refresh(); })
      .catch(() => setAccount(null))
      .finally(() => setChecking(false));
  }, [refresh]);

  async function signOut() {
    // There is no separate exam session any more: signing out here signs the site out.
    await signOutDevice();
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
          <h2 className="exam-signin-title">{ar ? 'ادخل بحسابك الأول' : 'Sign in with your account first'}</h2>
          <p className="exam-hint">{ar
            ? 'الامتحان بيفتح بحسابك على الموقع. سجّل بجوجل (أو مايكروسوفت لما يتفتح)، وبعدها اكتب كود الدخول اللي الدكتور اداهولك.'
            : 'An exam opens with your site account. Sign in with Google (or Microsoft once it is enabled), then type the entry code your doctor gave you.'}</p>
          <GoogleButton mode="signin" />
          <MsButton />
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
  const [pending, setPending] = useState<QuizCard | null>(null);
  const [gateReady, setGateReady] = useState(false);
  const [paper, setPaper] = useState<{ attempt: string; title: string; seconds: number; questions: Question[] } | null>(null);
  const [lost, setLost] = useState(false);
  const answersRef = useRef<(string | null)[]>([]);
  const [answers, setAnswers] = useState<(string | null)[]>([]);
  useEffect(() => { answersRef.current = answers; }, [answers]);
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
    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        events.current.fullscreen += 1;
        // Put the paper back in full screen: leaving it is recorded and then undone.
        document.documentElement.requestFullscreen?.().catch(() => undefined);
      }
    };
    document.addEventListener('visibilitychange', onHidden);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('visibilitychange', onHidden);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [paper]);

  // The guard: a signed heartbeat every 15 seconds, and the signals the doctor should see. The server
  // refuses a paper whose heartbeat stopped, so removing the extension ends the attempt.
  useEffect(() => {
    if (!paper) return;
    let stopped = false;
    const guard = { copy: 0, paste: 0, devtools: 0, blur: 0, print: 0, download: 0, screen: 0, devtoolsOpen: false, pasteBlocked: false };
    const bump = (key: 'copy' | 'paste' | 'devtools' | 'blur' | 'print' | 'download' | 'screen') => { guard[key] += 1; };
    const onCopy = (e: Event) => { bump('copy'); e.preventDefault(); };
    // Printing is blocked and counted: Ctrl+P, the browser menu's print, and window.print all land here.
    const onPrintKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); bump('print'); }
    };
    const onBeforePrint = () => { bump('print'); };
    const onScreen = async () => {
      try {
        const anyWin = window as Window & { getScreenDetails?: () => Promise<{ screens: unknown[] }> };
        if (anyWin.getScreenDetails) {
          const details = await anyWin.getScreenDetails();
          if (details.screens.length > 1) bump('screen');
        } else if (window.screen && (window.screen as Screen & { isExtended?: boolean }).isExtended) {
          bump('screen');
        }
      } catch { /* permission refused is not proof of a second screen */ }
    };
    const onPaste = (e: Event) => { guard.paste += 1; guard.pasteBlocked = true; e.preventDefault(); };
    const onBlur = () => { guard.blur += 1; };
    // DevTools heuristics: a debugger statement pauses only when a debugger is attached, and a wide
    // window/viewport gap means a docked panel is open.
    const probe = () => {
      const t0 = performance.now();
      // eslint-disable-next-line no-debugger
      debugger;
      const paused = performance.now() - t0;
      const gap = Math.abs(window.outerWidth - window.innerWidth) > 160 || Math.abs(window.outerHeight - window.innerHeight) > 160;
      if (paused > 120 || gap) { guard.devtools += 1; guard.devtoolsOpen = true; }
    };
    const stopEvents = onExtensionEvent((kind) => { if (kind === 'download') bump('download'); });
    const realPrint = window.print;
    window.print = () => { bump('print'); };
    document.addEventListener('keydown', onPrintKey, true);
    window.addEventListener('beforeprint', onBeforePrint);
    void onScreen();
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
    document.addEventListener('paste', onPaste, true);
    document.addEventListener('contextmenu', onCopy, true);
    window.addEventListener('blur', onBlur);
    const beat = async () => {
      if (stopped) return;
      probe();
      void onScreen();
      const proof = await signChallenge('', 2000, paper.attempt);
      if (stopped) return;
      try {
        const res = await examApi.beat(paper.attempt, proof, { ...guard, ...events.current }, answersRef.current);
        if (res && res.closed) { stopped = true; setLost(true); setErr(ar ? 'الورقة اتقفلت: كنت بعيد عنها أكتر من المسموح.' : 'Your paper was closed: you were away from it longer than allowed.'); }
      } catch (e) {
        const code = (e as { code?: string }).code ?? '';
        if (code === 'gate_required' || code === 'heartbeat_lost' || code === 'already_submitted') {
          stopped = true;
          setLost(code === 'heartbeat_lost');
          setErr(code === 'gate_required'
            ? (ar ? 'إضافة الامتحان مش شغالة. الورقة وقفت.' : 'The exam extension stopped answering. Your paper is paused.')
            : (ar ? 'الورقة اتقفلت.' : 'Your paper was closed.'));
        }
      }
    };
    const timer = window.setInterval(() => void beat(), 15_000);
    void beat();
    return () => {
      stopped = true;
      stopEvents();
      window.print = realPrint;
      document.removeEventListener('keydown', onPrintKey, true);
      window.removeEventListener('beforeprint', onBeforePrint);
      window.clearInterval(timer);
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCopy, true);
      document.removeEventListener('paste', onPaste, true);
      document.removeEventListener('contextmenu', onCopy, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [paper]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start(quiz: QuizCard) {
    setErr(''); setBusy(true);
    let state: GateState = 'missing';
    try {
      state = await checkExtension();
    } catch {
      state = 'missing';
    }
    if (state !== 'ready') {
      setGate(state);
      setPending(quiz);
      setBusy(false);
      return;
    }
    await begin(quiz);
  }

  // The gate is showing: keep asking the extension until it answers, then walk the student straight in.
  useEffect(() => {
    if (!pending || (gate !== 'missing' && gate !== 'stale')) return;
    const stop = waitForExtension(() => {
      setGateReady(true);
      const quiz = pending;
      setGate(null); setPending(null);
      if (quiz) void begin(quiz);
    });
    return stop;
  }, [pending, gate]); // eslint-disable-line react-hooks/exhaustive-deps

  async function begin(quiz: QuizCard) {
    setBusy(true);
    try {
      // A fresh session for the exam: the origin's caches are dropped so nothing stale answers for the app.
      try {
        if ('caches' in window) {
          const names = await caches.keys();
          await Promise.all(names.map((n) => caches.delete(n)));
        }
        window.sessionStorage.clear();
      } catch { /* nothing to clear */ }
      const [proof, webrtc] = await Promise.all([signChallenge(quiz.id), webrtcAddresses()]);
      const client = { tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '', lang: navigator.language || '', webrtc };
      const res = await examApi.start(quiz.id, code, proof, client);
      setLost(false);
      setPaper({ attempt: res.attempt, title: res.title, seconds: res.seconds, questions: res.questions });
      setAnswers(res.questions.map(() => null));
      setIndex(0);
      deadline.current = Date.now() + res.seconds * 1000;
      setLeft(res.seconds);
      setCode('');
      events.current = { tab: 0, fullscreen: 0 };
      setGateReady(false);
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    } catch (e) {
      const c = (e as { code?: string }).code ?? '';
      setErr(c === 'bad_quiz_password' ? (ar ? 'باسورد الكود غلط.' : 'That quiz code is wrong.')
        : c === 'already_taken' ? (ar ? 'انت امتحنت الكويز ده خلاص. الدكتور بس اللي يفتحه تاني.' : 'You already took this quiz. Only the doctor can reopen it.')
          : c === 'closed' ? (ar ? 'الكويز ده مقفول دلوقتي.' : 'This quiz is closed now.')
            : c === 'network_refused' ? (ar ? 'الامتحان بيفتح على نت عادي بس. اقفل الـ VPN وحاول تاني.' : 'The exam opens on a plain network only. Turn off the VPN and try again.')
              : c === 'gate_required' ? (ar ? 'الإضافة مش موقعة الطلب. اقفل الصفحة وافتحها تاني، ولو فضلت كده حدّث الإضافة.' : 'The extension did not sign the request. Reload the page, and if it keeps happening update the extension.')
              : (ar ? 'مفيش اتصال. جرّب تاني.' : 'No connection. Try again.'));
    } finally { setBusy(false); }
  }

  async function submit() {
    if (!paper || lost) return;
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
        {lost && (
          <div className="exam-gate" role="alert">
            <b>{ar ? 'الورقة متجمّدة.' : 'Your paper is frozen.'}</b>
            <p>{ar ? 'إضافة الامتحان وقفت عن الرد، فالسيرفر قفل الورقة. نزّل الإضافة من جديد وافتح الكويز من الأول؛ الدكتور هيشوف إن الجلسة اتقطعت.' : 'The exam extension stopped answering, so the server closed the paper. Reinstall the extension and open the quiz again; the doctor will see that the session broke.'}</p>
          </div>
        )}
        <div className="exam-progress">{index + 1} / {paper.questions.length} · {answered} {ar ? 'متجاوب' : 'answered'}</div>
        <article className="exam-q" key={question.n}>
          <p className="exam-q-prompt"><b>{question.n}.</b> {question.prompt}</p>
          {question.images && question.images.length > 0 && (
            <div className="exam-q-images">
              {question.images.map((src, i) => <img key={i} src={src} alt="" loading="lazy" />)}
            </div>
          )}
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

  // No extension, no room: this screen replaces the exam rather than sitting under it.
  if (gate === 'missing' || gate === 'stale') {
    return (
      <section className="exam-room exam-gate-screen">
        <div className="exam-gate" role="alert">
          <b>{gate === 'stale' ? (ar ? 'إضافة الامتحان قديمة.' : 'Your exam extension is out of date.') : (ar ? 'الامتحان بيفتح بإضافة مجهرك.' : 'The exam opens with the Mijharak extension.')}</b>
          <p>{gate === 'stale'
            ? (ar ? 'ثبّت النسخة الجديدة من نفس الصفحة، وبعدها هتدخل لوحدك.' : 'Install the new version from the same page, then you are let in by yourself.')
            : (ar ? 'ثبّتها مرة واحدة، وبعدها كل امتحان بيفتح بيها. من غيرها مفيش دخول.' : 'Install it once and every exam opens with it. Without it there is no entry.')}</p>
          <a className="button button-primary" href={EXTENSION_INSTALL_URL} target="_blank" rel="noreferrer noopener">{ar ? 'ثبّت الإضافة' : 'Install the extension'}</a>
          <button type="button" className="button" onClick={() => { setGate(null); void checkExtension().then(setGate); }}>{ar ? 'ثبّتها خلاص؟ جرّب تاني' : 'Installed it? Check again'}</button>
          <p className="exam-gate-watch" aria-live="polite">
            {gateReady ? (ar ? 'الإضافة شغالة — بنجهز الورقة.' : 'The extension is answering — opening your paper.') : (ar ? 'بندوّر على الإضافة… أول ما تتثبت هتدخل لوحدك.' : 'Looking for the extension… once it is installed you are let in by yourself.')}
          </p>
        </div>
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

      {err && <p className="exam-msg" role="alert">{err}</p>}
    </section>
  );
}

// What the doctor reads on a row: the tab and full-screen events are a note, never a lock-out.
function noteFor(row: ResultRow, ar: boolean): string {
  const bits: string[] = [];
  if (row.tabSwitches) bits.push(ar ? `خرج من التاب ${row.tabSwitches} مرة` : `left the tab ${row.tabSwitches}×`);
  if (row.fullscreenExits) bits.push(ar ? `خرج من الشاشة الكاملة ${row.fullscreenExits} مرة` : `left full screen ${row.fullscreenExits}×`);
  if (row.devtoolsOpen) bits.push(ar ? 'أدوات المطوّر اتفتحت' : 'devtools opened');
  if (row.copyAttempts) bits.push(ar ? `حاول ينسخ ${row.copyAttempts} مرة` : `copy tried ${row.copyAttempts}×`);
  if (row.pasteAttempts) bits.push(ar ? `حاول يلزق ${row.pasteAttempts} مرة` : `paste tried ${row.pasteAttempts}×`);
  if (row.printAttempts) bits.push(ar ? `حاول يطبع ${row.printAttempts} مرة` : `print tried ${row.printAttempts}×`);
  if (row.downloadAttempts) bits.push(ar ? `حاول ينزّل ملف ${row.downloadAttempts} مرة` : `download tried ${row.downloadAttempts}×`);
  if (row.secondScreen) bits.push(ar ? 'شاشة تانية موصولة' : 'second screen');
  if (row.sameNetwork) bits.push(ar ? 'على نفس الشبكة مع طالب تاني' : 'same network as another student');
  if (row.closed) bits.push(ar ? `الورقة اتقفلت (${row.closed === 'away_budget' ? 'بعد عن الورقة' : row.closed})` : `paper closed (${row.closed === 'away_budget' ? 'away too long' : row.closed})`);
  if (row.late) bits.push(ar ? 'سلّم بعد الوقت' : 'handed in late');
  return bits.length ? bits.join(' · ') : (ar ? 'مفيش ملاحظات' : 'nothing to note');
}

function DoctorRoom({ account, quizzes, refresh, onSignOut, ar }: { account: Account; quizzes: QuizCard[]; refresh: () => Promise<void>; onSignOut: () => void; ar: boolean }) {
  const lang = ar ? 'ar' : 'en';
  const choices = useMemo(() => slideChoices(lang), [lang]);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [minutes, setMinutes] = useState(15);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<QuizFull | null>(null);
  const [results, setResults] = useState<{ quiz: QuizCard; rows: ResultRow[] } | null>(null);

  async function createDraft(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg('');
    try {
      const res = await examApi.create(title.trim(), code, Math.max(1, Math.min(120, minutes)) * 60);
      setTitle(''); setCode('');
      setMsg(ar ? 'الكويز اتفتح كمسودة. اكتب الأسئلة واعتمدها، وبعدها انشره.' : 'The quiz is a draft. Write and approve the questions, then publish.');
      await refresh();
      setEditing(await examApi.get(res.quiz.id));
    } catch (err) {
      const c = (err as { code?: string }).code ?? '';
      setMsg(c === 'short_password' ? (ar ? 'باسورد الكويز لازم ٨ حروف على الأقل.' : 'The quiz code needs at least 8 characters.') : (ar ? 'مش قادر أفتح الكويز. جرّب تاني.' : 'Could not open the quiz. Try again.'));
    } finally { setBusy(false); }
  }

  async function open(id: string) {
    setMsg('');
    try { setEditing(await examApi.get(id)); } catch { setMsg(ar ? 'مش قادر أفتح الكويز.' : 'Could not open that quiz.'); }
  }

  async function results_(quiz: QuizCard) {
    const res = await examApi.results(quiz.id).catch(() => null);
    if (res) setResults({ quiz: res.quiz, rows: res.results });
  }

  function exportXlsx(quiz: QuizCard, rows: ResultRow[]) {
    const sheet = [
      [ar ? 'الإيميل' : 'Email', ar ? 'الدرجة' : 'Score', ar ? 'من' : 'Out of', ar ? 'ملاحظة' : 'Note',
        ar ? 'خرج من التاب' : 'Tab switches', ar ? 'خرج من الشاشة' : 'Fullscreen exits',
        ar ? 'أدوات المطوّر' : 'DevTools', ar ? 'نسخ' : 'Copy tries', ar ? 'لزق' : 'Paste tries',
        ar ? 'طباعة' : 'Print tries', ar ? 'تنزيل' : 'Download tries', ar ? 'شاشة تانية' : 'Second screen',
        ar ? 'ثواني بره الورقة' : 'Away seconds', ar ? 'نفس الشبكة' : 'Same network', ar ? 'اتقفلت' : 'Closed',
        ar ? 'وقت التسليم' : 'Handed in'],
      ...rows.map((r) => [r.email, r.score, r.total, noteFor(r, ar), r.tabSwitches, r.fullscreenExits,
        r.devtoolsOpen ? (ar ? 'اتفتحت' : 'opened') : '', r.copyAttempts ?? 0, r.pasteAttempts ?? 0,
        r.printAttempts ?? 0, r.downloadAttempts ?? 0, r.secondScreen ? (ar ? 'أيوه' : 'yes') : '',
        r.awaySeconds ?? 0, r.sameNetwork ? (ar ? 'أيوه' : 'yes') : '', r.closed ?? '',
        new Date(r.submitted).toISOString().slice(0, 16).replace('T', ' ')]),
    ];
    downloadBlob(buildXlsx(quiz.title.slice(0, 28) || 'results', sheet), `${(quiz.title || 'quiz').replace(/[^\p{L}\p{N} _-]/gu, '').slice(0, 40) || 'quiz'}-results.xlsx`);
  }

  if (editing) {
    return (
      <QuizBuilder
        data={editing}
        ar={ar}
        choices={choices}
        onBack={async () => { setEditing(null); await refresh(); }}
        onChange={setEditing}
      />
    );
  }

  return (
    <section className="exam-room">
      <div className="exam-who">
        <span>{account.email} · {ar ? 'دكتور' : 'doctor'}</span>
        <button type="button" className="link-button" onClick={onSignOut}>{ar ? 'خروج' : 'Sign out'}</button>
      </div>

      <form className="exam-card" onSubmit={createDraft}>
        <h2 className="chal-sub">{ar ? 'كويز جديد' : 'A new quiz'}</h2>
        <div className="exam-form">
          <label><span>{ar ? 'اسم الكويز' : 'Quiz name'}</span><input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={120} placeholder={ar ? 'عملي الأنسجة — الأسبوع الرابع' : 'Histology practical — week four'} /></label>
          <label><span>{ar ? 'باسورد الدخول (انت اللي بتكتبه)' : 'Entry password (you type it)'}</span><input value={code} onChange={(e) => setCode(e.target.value)} required minLength={8} dir="ltr" autoComplete="new-password" placeholder={ar ? '٨ حروف على الأقل' : 'At least 8 characters'} /></label>
          <label><span>{ar ? 'مدة الامتحان (دقايق)' : 'Time limit (minutes)'}</span><input type="number" min={1} max={120} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} dir="ltr" /></label>
        </div>
        <p className="exam-hint">{ar ? 'الباسورد بيتخزن مشفّر ومش بيظهر لحد تاني، ولا حتى ليك بعد كده. الكويز بيفضل مسودة لحد ما تعتمد الأسئلة وتنشره.' : 'The password is stored hashed and shown to nobody else, not even you afterwards. The quiz stays a draft until you approve its questions and publish it.'}</p>
        <button className="button button-primary" type="submit" disabled={busy || !title.trim() || code.length < 8}>{busy ? (ar ? 'بجهز…' : 'Building…') : (ar ? 'افتح مسودة' : 'Start a draft')}</button>
        {msg && <p className="exam-msg" role="status">{msg}</p>}
      </form>

      <h2 className="chal-sub">{ar ? 'كويزاتك' : 'Your quizzes'}</h2>
      {quizzes.length === 0 ? <p className="study-empty">{ar ? 'لسه مفيش كويزات.' : 'No quizzes yet.'}</p> : quizzes.map((quiz) => (
        <article className="exam-card" key={quiz.id}>
          <div className="exam-card-head">
            <b>{quiz.title}</b>
            <span>{quiz.status === 'published' ? (ar ? 'منشور' : 'published') : (ar ? 'مسودة' : 'draft')} · {quiz.count} {ar ? 'سؤال معتمد' : 'approved'} · {quiz.attempts ?? 0} {ar ? 'تسليم' : 'handed in'}</span>
          </div>
          <div className="exam-actions">
            <button className="button button-primary" type="button" onClick={() => void open(quiz.id)}>{ar ? 'الأسئلة' : 'Questions'}</button>
            <button className="button" type="button" onClick={() => void results_(quiz)}>{ar ? 'النتايج' : 'Results'}</button>
            <button className="button" type="button" onClick={async () => { await examApi.publish(quiz.id, quiz.status !== 'published'); await refresh(); }}>{quiz.status === 'published' ? (ar ? 'رجّعه مسودة' : 'Back to draft') : (ar ? 'انشره للطلبة' : 'Publish it')}</button>
            <button className="button" type="button" onClick={async () => { await examApi.state(quiz.id, { reopen: true }); await refresh(); }}>{ar ? 'محاولة تانية للكل' : 'Let everyone try again'}</button>
          </div>
        </article>
      ))}

      {results && (
        <section className="exam-card">
          <div className="exam-card-head">
            <b>{results.quiz.title}</b>
            <span className="exam-hint">{ar ? `الورقة بتقفل لو الطالب بعد ${results.quiz.awayLimit ?? 20} ثانية.` : `A paper closes if the student is away ${results.quiz.awayLimit ?? 20} seconds.`}</span>
            <button type="button" className="link-button" onClick={() => setResults(null)}>{ar ? 'اقفل' : 'Close'}</button>
          </div>
          {results.rows.length === 0 ? <p className="study-empty">{ar ? 'مفيش تسليمات لسه.' : 'No submissions yet.'}</p> : (
            <>
              <table className="exam-table">
                <thead><tr><th>{ar ? 'الإيميل' : 'Email'}</th><th>{ar ? 'الدرجة' : 'Score'}</th><th>{ar ? 'ملاحظة' : 'Note'}</th></tr></thead>
                <tbody>
                  {results.rows.map((row) => (
                    <tr key={`${row.email}-${row.submitted}`}>
                      <td dir="ltr">{row.email}</td>
                      <td>{row.score} / {row.total}</td>
                      <td>{noteFor(row, ar)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <button className="button" type="button" onClick={() => exportXlsx(results.quiz, results.rows)}>{ar ? 'نزّل Excel' : 'Download Excel'}</button>
            </>
          )}
        </section>
      )}
    </section>
  );
}

type BuilderProps = {
  data: QuizFull;
  ar: boolean;
  choices: { id: string; title: string; department: string }[];
  onBack: () => Promise<void>;
  onChange: (next: QuizFull) => void;
};

// The builder: one question at a time, on a picture the doctor picks from the site or uploads from their
// device. Every question is a draft until the doctor approves it, and the quiz itself only reaches
// students after "انشره للطلبة" - which the server refuses while nothing is approved.
function QuizBuilder({ data, ar, choices, onBack, onChange }: BuilderProps) {
  const { quiz, questions } = data;
  const [index, setIndex] = useState<number | null>(null);
  const [images, setImages] = useState<string[]>([]);
  const [prompt, setPrompt] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [right, setRight] = useState(0);
  const [picker, setPicker] = useState(false);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  const shown = choices.filter((c) => !search || c.title.toLowerCase().includes(search.toLowerCase())).slice(0, 48);
  const approved = questions.filter((q) => q.approved).length;

  function reset() {
    setIndex(null); setImages([]); setPrompt(''); setOptions(['', '', '', '']); setRight(0); setMsg('');
  }

  function edit(i: number) {
    const q = questions[i];
    setIndex(i); setImages([...(q.images ?? [])]); setPrompt(q.prompt);
    setOptions([...q.options]); setRight(q.right); setMsg('');
  }

  async function upload(files: FileList | null) {
    if (!files || files.length === 0) return;
    const added: string[] = [];
    for (const file of Array.from(files).slice(0, 6)) {
      if (!file.type.startsWith('image/')) { setMsg(ar ? 'الملف لازم يكون صورة.' : 'That file is not an image.'); continue; }
      const dataUrl = await shrinkImage(file);
      if (!dataUrl) { setMsg(ar ? 'صورة كبيرة أوي. جرّب صورة أصغر.' : 'One image is too large. Try a smaller one.'); continue; }
      added.push(dataUrl);
    }
    if (added.length) { setImages((prev) => [...prev, ...added].slice(0, 6)); setPicker(false); setMsg(''); }
  }

  async function save(approve: boolean) {
    if (!prompt.trim() || options.some((o) => !o.trim())) { setMsg(ar ? 'اكتب السؤال والأربع اختيارات.' : 'Write the question and all four options.'); return; }
    setBusy(true); setMsg('');
    try {
      const res = await examApi.saveQuestion(quiz.id, { prompt, options, right, images, approved: approve }, index ?? undefined);
      const questionsNext = res.questions;
      if (approve && index === null) {
        const saved = await examApi.approveQuestion(quiz.id, res.index, true);
        onChange({ ...data, questions: saved.questions });
      } else {
        onChange({ ...data, questions: questionsNext });
      }
      reset();
    } catch (err) {
      const c = (err as { code?: string }).code ?? '';
      setMsg(c === 'quiz_too_large' ? (ar ? 'الكويز كبر أوي بالصور. شيل صورة أو صغّرها.' : 'The quiz is too big with these images. Remove one or use a smaller picture.') : (ar ? 'مش قادر أحفظ السؤال.' : 'Could not save the question.'));
    } finally { setBusy(false); }
  }

  async function toggleApprove(i: number) {
    const res = await examApi.approveQuestion(quiz.id, i, !questions[i].approved).catch(() => null);
    if (res) onChange({ ...data, questions: res.questions });
  }

  async function remove(i: number) {
    const res = await examApi.removeQuestion(quiz.id, i).catch(() => null);
    if (res) { onChange({ ...data, questions: res.questions }); reset(); }
  }

  async function publish(on: boolean) {
    setMsg('');
    try {
      const res = await examApi.publish(quiz.id, on);
      onChange({ ...data, quiz: { ...quiz, status: res.status === 'published' ? 'published' : 'draft' } });
      setMsg(res.status === 'published' ? (ar ? 'الكويز بقى متاح للطلبة.' : 'The quiz is open to students now.') : (ar ? 'الكويز رجع مسودة، الطلبة مش هيشوفوه.' : 'The quiz is a draft again; students cannot see it.'));
    } catch (err) {
      const c = (err as { code?: string }).code ?? '';
      setMsg(c === 'nothing_approved' ? (ar ? 'اعتمد سؤال واحد على الأقل قبل النشر.' : 'Approve at least one question before publishing.') : (ar ? 'مش قادر أنشر.' : 'Could not publish.'));
    }
  }

  return (
    <section className="exam-room">
      <div className="exam-who">
        <button type="button" className="link-button" onClick={() => void onBack()}>{ar ? 'رجوع' : 'Back'}</button>
        <span>{quiz.title} · {quiz.status === 'published' ? (ar ? 'منشور' : 'published') : (ar ? 'مسودة' : 'draft')}</span>
      </div>

      <div className="exam-card">
        <div className="exam-card-head">
          <b>{ar ? `${approved} سؤال معتمد من ${questions.length}` : `${approved} approved of ${questions.length}`}</b>
          <button className="button button-primary" type="button" disabled={approved === 0} onClick={() => void publish(quiz.status !== 'published')}>
            {quiz.status === 'published' ? (ar ? 'رجّعه مسودة' : 'Back to draft') : (ar ? 'انشره للطلبة' : 'Publish it')}
          </button>
        </div>
        <p className="exam-hint">{ar ? 'الطلبة مش بيشوفوا أي سؤال غير معتمد. النشر بيفتح الكويز، وإلغاؤه بيقفله.' : 'Students never see an unapproved question. Publishing opens the quiz; switching back closes it.'}</p>
        {msg && <p className="exam-msg" role="status">{msg}</p>}
      </div>

      <form className="exam-card" onSubmit={(e) => { e.preventDefault(); void save(false); }}>
        <h2 className="chal-sub">{index === null ? (ar ? 'سؤال جديد' : 'A new question') : (ar ? `تعديل السؤال ${index + 1}` : `Editing question ${index + 1}`)}</h2>
        <div className="exam-image-pick">
          {images.length === 0 ? <div className="exam-image-empty">{ar ? 'مفيش صور' : 'No pictures yet'}</div> : (
            <div className="exam-image-strip">
              {images.map((src, i) => (
                <figure className="exam-image-item" key={`${i}-${src.slice(-12)}`}>
                  <img className="exam-image-preview" src={src} alt="" />
                  <button type="button" className="exam-image-remove" onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))} aria-label={ar ? 'شيل الصورة' : 'Remove this picture'}>×</button>
                  <figcaption>{i + 1}</figcaption>
                </figure>
              ))}
            </div>
          )}
          <div className="exam-actions">
            <button className="button" type="button" onClick={() => setPicker((p) => !p)} disabled={images.length >= 6}>{ar ? 'اختار من شرائح الموقع' : 'Pick a site slide'}</button>
            <label className="button exam-upload">
              {ar ? 'ارفع صور من جهازك' : 'Upload from your device'}
              <input type="file" accept="image/*" multiple onChange={(e) => void upload(e.target.files)} />
            </label>
          </div>
          <p className="exam-hint">{ar ? `${images.length} صورة من ٦ كحد أقصى. الترتيب اللي شايفه هو ترتيبها في ورقة الطالب.` : `${images.length} of 6 pictures at most, in the order the student sees them.`}</p>
        </div>
        {picker && (
          <div className="exam-picker">
            <input className="exam-search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={ar ? 'دوّر على شريحة' : 'Search slides'} />
            <div className="exam-pick-grid">
              {shown.map((slide) => {
                const src = specimenMedia[slide.id]?.src;
                if (!src) return null;
                return (
                  <button key={slide.id} type="button" className={`exam-pick-thumb${images.includes(src) ? ' is-picked' : ''}`} onClick={() => { setImages((prev) => (prev.includes(src) || prev.length >= 6 ? prev : [...prev, src])); setPicker(false); }}>
                    <img src={src} alt="" /><span>{slide.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <label className="exam-field"><span>{ar ? 'السؤال' : 'Question'}</span><textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} rows={3} maxLength={400} placeholder={ar ? 'الشريحة دي بتوضح إيه؟' : 'What does this slide show?'} /></label>
        {options.map((option, i) => (
          <label className="exam-option" key={i}>
            <input type="radio" name="right" checked={right === i} onChange={() => setRight(i)} aria-label={ar ? 'الإجابة الصح' : 'The right answer'} />
            <input value={option} onChange={(e) => setOptions((prev) => prev.map((o, idx) => (idx === i ? e.target.value : o)))} maxLength={200} placeholder={ar ? `اختيار ${i + 1}` : `Option ${i + 1}`} />
          </label>
        ))}
        <div className="exam-actions">
          <button className="button" type="submit" disabled={busy}>{ar ? 'احفظ كمسودة' : 'Save as draft'}</button>
          <button className="button button-primary" type="button" disabled={busy} onClick={() => void save(true)}>{ar ? 'احفظ واعتمد' : 'Save and approve'}</button>
          {index !== null && <button className="button" type="button" onClick={reset}>{ar ? 'إلغاء التعديل' : 'Cancel edit'}</button>}
        </div>
        {msg && <p className="exam-msg" role="alert">{msg}</p>}
      </form>

      <h2 className="chal-sub">{ar ? 'الأسئلة' : 'Questions'}</h2>
      {questions.length === 0 ? <p className="study-empty">{ar ? 'لسه مفيش أسئلة. اكتب أول سؤال فوق.' : 'No questions yet. Write the first one above.'}</p> : questions.map((q, i) => (
        <article className={`exam-card${q.approved ? '' : ' is-draft'}`} key={q.id ?? i}>
          <div className="exam-card-head">
            <b>{i + 1}. {q.prompt}</b>
            <span>{q.approved ? (ar ? 'معتمد' : 'approved') : (ar ? 'مسودة' : 'draft')}</span>
          </div>
          {q.images && q.images.length > 0 && (
            <div className="exam-q-images">
              {q.images.map((src, idx) => <img key={idx} className="exam-q-image" src={src} alt="" />)}
            </div>
          )}
          <ol className="exam-q-options">{q.options.map((o, idx) => <li key={idx} className={idx === q.right ? 'is-right' : ''}>{o}</li>)}</ol>
          <div className="exam-actions">
            <button className="button" type="button" onClick={() => edit(i)}>{ar ? 'عدّل' : 'Edit'}</button>
            <button className="button" type="button" onClick={() => void toggleApprove(i)}>{q.approved ? (ar ? 'شيل الاعتماد' : 'Un-approve') : (ar ? 'اعتمد' : 'Approve')}</button>
            <button className="quiet-button" type="button" onClick={() => void remove(i)}>{ar ? 'احذف' : 'Delete'}</button>
          </div>
        </article>
      ))}
    </section>
  );
}

// Uploaded pictures are resized in the browser before they are sent: a phone photo of a slide does not
// need to be 4 MB for a question, and the quiz is stored as one small row.
async function shrinkImage(file: File): Promise<string | null> {
  const raw = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('read_failed'));
    reader.readAsDataURL(file);
  }).catch(() => null);
  if (!raw) return null;
  if (raw.length <= 300_000) return raw;
  const img = await new Promise<HTMLImageElement | null>((resolve) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => resolve(null);
    el.src = raw;
  });
  if (!img) return null;
  const scale = Math.min(1, 900 / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const out = canvas.toDataURL('image/jpeg', 0.78);
  return out.length <= 380_000 ? out : null;
}
