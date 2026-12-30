import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { startGoogle } from '../lib/google';
import { getAdminSession, clearAdminSession, alertState, enableAdminAlerts, disableAdminAlerts, AlertFailure, type AlertState } from '../lib/adminSession';
import { MaintenanceCard } from '../components/MaintenanceCard';

type Row = { nick: string; score: number; correct?: number; games?: number; last_at?: number; month?: string; at?: number };
type Msg = { nick: string; created: number; seen_at: number | null };
type Photo = { nick: string; pub: string; status: string; updated: number; image: string };
type Data = { month: string; thisMonth: Row[]; archive: Row[]; messages?: Msg[] };
type SourceCounts = { totals: { source: string; players: number; inferred: number }[]; days: { day: string; web: number; android: number; inferred: number }[]; recorded: number; inferred: number };
type Analytics = { from: string; today: string; days: { day: string; visitors: number; signedIn: number; googleWeb: number; googleApp: number; msWeb: number; msApp: number; other: number; sessions: number; avgSessionMin: number | null; lastVisit: string | null }[]; people: { player: string; nick: string | null; provider: string | null; door: string | null; sessions: number; lastAt: number | null; lastMin: number | null; lastClock: string | null }[]; totals: { visitors: number; signIns: number; sessionsMeasured: number } };
type Visits = { today: string; todayPlayers: number; totalPlayers: number; withAccount: number; series: { day: string; players: number }[]; players: { id: string; nick: string; email: string | null; name: string | null; provider: string | null; source: string | null; sourceInferred: boolean; days: number; current: number; best: number; last: string }[]; topPages: { path: string; views: number }[]; exits: { path: string; stops: number }[]; playerPages: Record<string, { path: string; ms: number }[]> };
const KEY = 'scilab-admin-key';
// A US-format date and time is Latin digits with a comma and a Latin AM/PM, so inside an Arabic sentence
// the browser reorders it and the cell reads like "PM 6:35:49 ,11/27/2026". bdi with dir="ltr" isolates
// the run, so it stays "11/27/2026, 6:35:49 PM".
const Fmt = ({ t }: { t?: number | null }) => (t ? <bdi dir="ltr">{new Date(t).toLocaleString()}</bdi> : null);

// Owner-only list of names and scores (for giveaways). Not linked anywhere; the key is the ADMIN_KEY
// secret set in the Cloudflare dashboard and is kept only for this browser tab.
export function AdminPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [key, setKey] = useState(() => { try { return getAdminSession() || (sessionStorage.getItem(KEY) ?? ''); } catch { return ''; } });
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(e?: React.FormEvent) {
    e?.preventDefault(); setBusy(true); setErr('');
    try {
      const res = await fetch('/api/admin/data', { headers: { 'x-admin-key': key } });
      const body = await res.json().catch(() => ({})) as Data & { error?: string };
      if (res.ok && Array.isArray(body.thisMonth) && Array.isArray(body.archive)) { setData(body); try { if (!key.startsWith('gs.')) sessionStorage.setItem(KEY, key); } catch { /* ignored */ } }
      else if (key.startsWith('gs.') && res.status === 403) { clearAdminSession(); setKey(''); setErr(ar ? 'انتهت الجلسة. ادخل بجوجل تاني.' : 'Session expired. Sign in with Google again.'); }
      else setErr(body.error === 'admin_not_configured' ? (ar ? 'المفتاح لسه ما اتضافش في Cloudflare.' : 'The key is not set in Cloudflare yet.') : body.error === 'locked' ? (ar ? 'محاولات كتير. استنى 10 دقايق.' : 'Too many tries. Wait 10 minutes.') : (ar ? 'المفتاح غلط.' : 'Wrong key.'));
    } catch { setErr(ar ? 'مفيش اتصال.' : 'No connection.'); }
    setBusy(false);
  }
  useEffect(() => { if (key.startsWith('gs.')) void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [accounts, setAccounts] = useState<{ email: string; role: 'student' | 'doctor'; created: number; quizzes: number; nick?: string | null }[]>([]);
  const [promoteEmail, setPromoteEmail] = useState('');
  const [roleMsg, setRoleMsg] = useState('');
  async function loadAccounts() {
    try {
      const res = await fetch('/api/admin/accounts', { headers: { 'x-admin-key': key } });
      const body = await res.json().catch(() => ({})) as { accounts?: { email: string; role: 'student' | 'doctor'; created: number; quizzes: number }[] };
      setAccounts(Array.isArray(body.accounts) ? body.accounts : []);
    } catch { setRoleMsg(ar ? 'مفيش اتصال.' : 'No connection.'); }
  }
  async function setRole(email: string, role: 'student' | 'doctor') {
    setRoleMsg('');
    try {
      const res = await fetch('/api/admin/role', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ email, role }) });
      if (!res.ok) { setRoleMsg(ar ? 'مش قادر أغير الدور.' : 'Could not change the role.'); return; }
      await loadAccounts();
    } catch { setRoleMsg(ar ? 'مفيش اتصال.' : 'No connection.'); }
  }
  const [alerts, setAlerts] = useState<AlertState>('off');
  const [alertErr, setAlertErr] = useState('');
  useEffect(() => { if (data) void alertState().then(setAlerts); }, [data]);
  async function toggleAlerts() {
    setAlertErr('');
    try { setAlerts(alerts === 'on' ? await disableAdminAlerts(key) : await enableAdminAlerts(key)); }
    catch (e) {
      // The step and the browser's own words, small and Latin, so the next report says what broke instead of
      // "it did not work": permission, worker, vapid key, subscribe, or the server's answer.
      const detail = e instanceof AlertFailure ? e.message : String((e as Error)?.message ?? e).slice(0, 120);
      setAlertErr(`${ar ? 'ماتفعّلش.' : 'Could not turn on.'} (${detail})`);
    }
  }
  const [to, setTo] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [result, setResult] = useState('');
  async function send() {
    if (!to) return;
    setBusy(true); setResult('');
    try {
      const res = await fetch('/api/admin/winner', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ nick: to, message: text }) });
      const body = await res.json().catch(() => ({})) as { push?: string; error?: string };
      if (res.ok) { setResult(ar ? `اتحفظت لـ ${to}. ${body.push === 'sent' ? 'واتبعتله إشعار.' : 'مفيش إشعار (مش مفعّل). هتظهرله لما يفتح الموقع.'}` : `Saved for ${to}. ${body.push === 'sent' ? 'Push sent.' : 'No push (not enabled). Shown when they open the site.'}`); setTo(null); setText(''); void load(); }
      else setResult(body.error === 'no_such_player' ? (ar ? 'الاسم مش موجود.' : 'No such player.') : (ar ? 'ماتبعتش.' : 'Not sent.'));
    } catch { setResult(ar ? 'مفيش اتصال.' : 'No connection.'); }
    setBusy(false);
  }
  const msgBtn = (nick: string) => <button className="quiet-button" onClick={() => { setTo(nick); setResult(''); }}>{ar ? 'رسالة فائز' : 'Winner message'}</button>;
  const [chk, setChk] = useState('');
  const [chkRes, setChkRes] = useState('');
  async function checkCode() {
    setChkRes('');
    let res: Response;
    try { res = await fetch('/api/admin/code', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ code: chk }) }); } catch { setChkRes(ar ? 'مفيش اتصال.' : 'No connection.'); return; }
    if (res.status === 403 || res.status === 429) { guard(res); return; }
    const b = await res.json().catch(() => ({})) as { nick?: string };
    setChkRes(res.ok && b.nick ? (ar ? `الكود ده بتاع: ${b.nick}` : `This code belongs to: ${b.nick}`) : (ar ? 'مفيش حد بالكود ده.' : 'No player has this code.'));
  }
  const [actErr, setActErr] = useState('');
  // Shared check for the small admin calls: an expired session sends the owner back to sign-in, any other failure is shown.
  function guard(res: Response): boolean {
    if (res.ok) { setActErr(''); return true; }
    if (key.startsWith('gs.') && res.status === 403) { clearAdminSession(); setKey(''); setData(null); setErr(ar ? 'انتهت الجلسة. ادخل بجوجل تاني.' : 'Session expired. Sign in with Google again.'); }
    else setActErr(res.status === 429 ? (ar ? 'محاولات كتير. استنى شوية.' : 'Too many tries. Wait a bit.') : (ar ? 'العملية ماتمتش. جرب تاني.' : 'That did not work. Try again.'));
    return false;
  }
  type Opin = { id: number; nick: string; text: string; status: string; created: number; kind?: string; contact?: string | null };
  const [opins, setOpins] = useState<Opin[]>([]);
  async function loadOpins() {
    try {
      const res = await fetch('/api/admin/opinions', { headers: { 'x-admin-key': key } });
      const b = await res.json().catch(() => ({})) as { opinions?: Opin[] };
      if (guard(res)) setOpins(b.opinions ?? []);
    } catch { setActErr(ar ? 'مفيش اتصال.' : 'No connection.'); }
  }
  async function decideOpin(id: number, action: string) {
    try {
      const res = await fetch('/api/admin/opinion', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ id, action }) });
      if (!guard(res)) return;
    } catch { setActErr(ar ? 'مفيش اتصال.' : 'No connection.'); return; }
    void loadOpins();
  }
  const [photos, setPhotos] = useState<Photo[]>([]);
  async function loadPhotos() {
    try {
      const res = await fetch('/api/admin/photos', { headers: { 'x-admin-key': key } });
      const b = await res.json().catch(() => ({})) as { photos?: Photo[] };
      if (guard(res)) setPhotos(b.photos ?? []);
    } catch { setActErr(ar ? 'مفيش اتصال.' : 'No connection.'); }
  }
  async function decide(pub: string, action: 'approve' | 'reject' | 'remove') {
    try {
      const res = await fetch('/api/admin/photo', { method: 'POST', headers: { 'x-admin-key': key, 'content-type': 'application/json' }, body: JSON.stringify({ pub, action }) });
      if (!guard(res)) return;
    } catch { setActErr(ar ? 'مفيش اتصال.' : 'No connection.'); return; }
    void loadPhotos();
  }
  useEffect(() => { if (data) { void loadPhotos(); void loadOpins(); } }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const [visits, setVisits] = useState<Visits | null>(null);
  const [sourceCounts, setSourceCounts] = useState<SourceCounts | null>(null);
  async function loadSourceCounts() {
    try {
      const res = await fetch('/api/admin/sources', { headers: { 'x-admin-key': key } });
      const body = await res.json().catch(() => ({})) as SourceCounts & { error?: string };
      if (res.ok && Array.isArray(body.totals)) setSourceCounts(body);
    } catch { /* leave the block hidden */ }
  }
  const [an, setAn] = useState<Analytics | null>(null);
  async function loadAnalytics() {
    try {
      const res = await fetch('/api/admin/analytics', { headers: { 'x-admin-key': key } });
      const body = await res.json().catch(() => ({})) as Analytics & { error?: string };
      if (res.ok && Array.isArray(body.days)) setAn(body);
    } catch { /* the block stays hidden */ }
  }
  async function loadVisits() {
    try {
      const res = await fetch('/api/admin/visits', { headers: { 'x-admin-key': key } });
      const body = await res.json().catch(() => ({})) as Visits & { error?: string };
      if (res.ok && Array.isArray(body.series)) setVisits(body);
    } catch { /* the block just stays empty */ }
  }
  useEffect(() => { if (data) { void loadVisits(); void loadSourceCounts(); void loadAnalytics(); } }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = (rows: Row[]) => navigator.clipboard?.writeText(rows.map((r, i) => `${i + 1}\t${r.nick}\t${r.score}`).join('\n')).catch(() => undefined);

  return (
    <section className="admin-page">
      <h1>{ar ? 'لوحة المالك' : 'Owner view'}</h1>
      {data && <MessagesBox adminKey={key} ar={ar} />}
      {actErr && <p className="admin-error" role="alert">{actErr}</p>}
      {!data && (
        <form className="admin-login" onSubmit={load}>
          <input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={ar ? 'المفتاح السري' : 'Secret key'} autoComplete="off" />
          <button className="button button-primary" disabled={busy || key.length < 8}>{ar ? 'دخول' : 'Open'}</button>
          {err && <small>{err}</small>}
          <button type="button" className="button" disabled={busy} onClick={() => void startGoogle('admin')}>{ar ? 'دخول بحساب جوجل (المالك)' : 'Sign in with Google (owner)'}</button>
        </form>
      )}
      {data && (
        <>
          <MaintenanceCard adminKey={key} ar={ar} />
          <div className="admin-msg">
            <b>{ar ? 'إشعارات المالك على الجهاز ده' : 'Owner alerts on this device'}</b>
            <p>{ar ? 'بتوصلك إشعارات لما حد يكسر رقم قياسي، أو يسجل مستخدم جديد، أو يوصل رأي أو صورة محتاجة موافقتك. للجهاز ده بس.' : 'You get a notification when a record is broken, a new user registers, or an opinion or photo needs your approval. This device only.'}</p>
            {alerts === 'needs-install' && <p>{ar ? 'على الآيفون لازم تثبّت الموقع على الشاشة الرئيسية الأول.' : 'On iPhone, add the site to the home screen first.'}</p>}
            {alerts === 'unsupported' && <p>{ar ? 'المتصفح ده مش بيدعم الإشعارات.' : 'This browser does not support notifications.'}</p>}
            {alerts === 'denied' && <p>{ar ? 'الإشعارات متقفلة من إعدادات المتصفح.' : 'Notifications are blocked in the browser settings.'}</p>}
            {(alerts === 'on' || alerts === 'off') && <button className="button" onClick={() => void toggleAlerts()}>{alerts === 'on' ? (ar ? 'وقّف الإشعارات' : 'Turn off') : (ar ? 'فعّل الإشعارات' : 'Turn on')}</button>}
            {alertErr && <small> {alertErr}</small>}
          </div>
          {to && (
            <div className="admin-msg">
              <b>{ar ? `رسالة خاصة لـ ${to}` : `Private message to ${to}`}</b>
              <textarea value={text} maxLength={400} onChange={(e) => setText(e.target.value)} placeholder={ar ? 'مثلاً: كود الجائزة ... أو كلمني على ...' : 'e.g. your prize code ... or contact me at ...'} />
              <div><button className="button button-primary" onClick={send} disabled={busy || !text.trim()}>{ar ? 'ابعت' : 'Send'}</button> <button className="quiet-button" onClick={() => setTo(null)}>{ar ? 'إلغاء' : 'Cancel'}</button></div>
            </div>
          )}
          {result && <p>{result}</p>}
          <div className="admin-msg">
            <b>{ar ? 'تأكد من كود فايز' : 'Check a winner\'s code'}</b>
            <input value={chk} onChange={(e) => setChk(e.target.value)} placeholder="ABCDE-FGHIJ" dir="ltr" autoComplete="off" />
            <div><button className="button" onClick={checkCode} disabled={chk.replace(/[^A-Za-z0-9]/g, '').length < 10}>{ar ? 'اعرف الاسم' : 'Find name'}</button> {chkRes}</div>
          </div>
          <h2>{ar ? 'دكاترة الامتحانات' : 'Exam doctors'} <button className="quiet-button" onClick={() => void loadAccounts()}>{ar ? 'اعرض / تحديث' : 'Show / refresh'}</button></h2>
          <p>{ar ? 'الدكتور بيدخل بحسابه على الموقع (جوجل). اكتب إيميله هنا واديله دور دكتور، والصلاحية بتشتغل أول ما يدخل.' : 'A doctor signs in with their site account. Type the email here and give it the doctor role; it applies the moment that email signs in.'}</p>
          <div className="admin-promote">
            <input dir="ltr" type="email" value={promoteEmail} onChange={(e) => setPromoteEmail(e.target.value)} placeholder="name@example.com" autoComplete="off" />
            <button className="button" disabled={!promoteEmail.includes('@')} onClick={() => { const target = promoteEmail.trim().toLowerCase(); void setRole(target, 'doctor').then(() => setPromoteEmail('')); }}>{ar ? 'خليه دكتور' : 'Make doctor'}</button>
          </div>
          {roleMsg && <p className="admin-error" role="alert">{roleMsg}</p>}
          {accounts.length === 0 ? <p>{ar ? 'اضغط اعرض عشان تشوف المسجلين.' : 'Press Show to list who registered.'}</p> : (
            <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{ar ? 'الإيميل' : 'Email'}</th><th>{ar ? 'الدور' : 'Role'}</th><th>{ar ? 'كويزات' : 'Quizzes'}</th><th /></tr></thead>
              <tbody>{accounts.map((a) => (
                <tr key={a.email}><td dir="ltr">{a.email}{a.nick ? <><br /><small>{a.nick}</small></> : <><br /><small>{ar ? 'لسه ما دخلش' : 'not signed in yet'}</small></>}</td><td>{a.role === 'doctor' ? (ar ? 'دكتور' : 'doctor') : (ar ? 'طالب' : 'student')}</td><td>{a.quizzes}</td><td>
                  {a.role === 'student'
                    ? <button className="quiet-button" onClick={() => void setRole(a.email, 'doctor')}>{ar ? 'خليه دكتور' : 'Make doctor'}</button>
                    : <button className="quiet-button" onClick={() => void setRole(a.email, 'student')}>{ar ? 'رجّعه طالب' : 'Back to student'}</button>}
                </td></tr>
              ))}</tbody></table></div>
          )}
          <h2>{ar ? 'آراء الطلبة' : 'Student opinions'} <button className="quiet-button" onClick={() => void loadOpins()}>{ar ? 'تحديث' : 'Refresh'}</button></h2>
          {opins.length === 0 && <p>{ar ? 'مفيش آراء.' : 'No opinions.'}</p>}
          {opins.map((o) => (
            <div key={o.id} className="admin-msg">
              <b>{o.nick}</b> <small>{o.kind === 'feedback' ? (ar ? 'ملاحظة من زرار الملاحظات · ' : 'feedback button · ') : ''}{o.status === 'pending' ? (ar ? 'منتظر موافقتك' : 'waiting for you') : (ar ? 'معروض' : 'shown')}</small>
              <p>{o.text}</p>
              {o.contact && <small>{ar ? 'للتواصل (خاص): ' : 'Contact (private): '}{o.contact}</small>}
              <div>
                {o.status === 'pending' && <button className="button" onClick={() => void decideOpin(o.id, 'approve')}>{ar ? 'وافق' : 'Approve'}</button>}
                <button className="quiet-button" onClick={() => void decideOpin(o.id, o.status === 'pending' ? 'reject' : 'remove')}>{o.status === 'pending' ? (ar ? 'ارفض' : 'Reject') : (ar ? 'شيل' : 'Remove')}</button>
              </div>
            </div>
          ))}
          <h2>{ar ? 'صور اللاعبين' : 'Player photos'} <button className="quiet-button" onClick={() => void loadPhotos()}>{ar ? 'تحديث' : 'Refresh'}</button></h2>
          {photos.length === 0 && <p>{ar ? 'مفيش صور.' : 'No photos.'}</p>}
          <div className="admin-photos">
            {photos.map((p) => (
              <div key={p.pub} className="admin-photo">
                <img src={p.image} width={96} height={96} alt="" />
                <b>{p.nick}</b>
                <small>{p.status === 'pending' ? (ar ? 'منتظرة موافقتك' : 'waiting for you') : (ar ? 'موافق عليها' : 'approved')}</small>
                <div>
                  {p.status === 'pending' && <button className="button" onClick={() => void decide(p.pub, 'approve')}>{ar ? 'وافق' : 'Approve'}</button>}
                  <button className="quiet-button" onClick={() => void decide(p.pub, p.status === 'pending' ? 'reject' : 'remove')}>{p.status === 'pending' ? (ar ? 'ارفض' : 'Reject') : (ar ? 'شيل' : 'Remove')}</button>
                </div>
              </div>
            ))}
          </div>
          <h2>{ar ? 'الزيارات والسلاسل' : 'Visits and streaks'} <button className="quiet-button" onClick={() => void loadVisits()}>{ar ? 'تحديث' : 'Refresh'}</button></h2>
          {!visits ? <p>{ar ? 'بجيب الزيارات...' : 'Loading visits...'}</p> : (
            <>
              <p>{ar ? `النهاردة ${visits.todayPlayers} زائر. الموقع اتفتح من ${visits.totalPlayers} متصفح قبل كده، منهم ${visits.withAccount} لسه عندهم حساب.` : `${visits.todayPlayers} today. The site has been opened from ${visits.totalPlayers} browsers, and ${visits.withAccount} of them still have an account.`}</p>
              <small>{ar ? 'الرقم الكبير عدد المتصفحات اللي فتحت الموقع، مش عدد الطلبة الحاليين. الجدول تحت بيعرض اللي لسه عندهم حساب بس.' : 'The big number is browsers that opened the site, not current students. The table lists only those who still have an account.'}</small>
              <div className="visit-bars" aria-hidden="true">
                {visits.series.map((d) => (
                  <span key={d.day} className="visit-bar" title={`${d.day} · ${d.players}`}>
                    <i style={{ height: `${visits.series.reduce((m, x) => Math.max(m, x.players), 0) ? Math.max(6, Math.round((d.players / visits.series.reduce((m, x) => Math.max(m, x.players), 0)) * 100)) : 6}%` }} />
                    <em>{d.players}</em>
                  </span>
                ))}
              </div>
              <small>{ar ? 'آخر 14 يوم. الرقم تحت كل عمود عدد اللاعبين.' : 'Last 14 days. The number under each bar is players.'}</small>
              {sourceCounts && (
                <div className="admin-sources">
                  <h3>{ar ? 'دخلوا منين' : 'Where they signed in from'}</h3>
                  <p><small>{ar
                    ? `مسجّل فعلاً: ${sourceCounts.recorded} حساب · مستنتج من غير تسجيل: ${sourceCounts.inferred} حساب (كلهم ويب، لأن الويب كان الباب الوحيد قبل ما نسجّل المصدر).`
                    : `Recorded: ${sourceCounts.recorded} accounts · Inferred, never recorded: ${sourceCounts.inferred} (all web, because the site was the only door before the source was stored).`}</small></p>
                  <ul className="visit-pages">
                    {sourceCounts.totals.map((t) => <li key={t.source}><span>{t.source === 'android' ? (ar ? 'التطبيق' : 'App') : t.source === 'web' ? (ar ? 'الويب' : 'Web') : t.source}</span><span>{t.players}{t.inferred > 0 ? ` (${t.inferred} ${ar ? 'مستنتج' : 'inferred'})` : ''}</span></li>)}
                  </ul>
                  {sourceCounts.days.length > 0 && (
                    // Web and app are two rows under each day, not two columns beside it: on a phone the three
                    // columns squeezed until the numbers could not be read.
                    <div className="visit-sources">
                      {sourceCounts.days.slice(0, 14).map((d) => (
                        <div className="visit-source-day" key={d.day}>
                          <bdi dir="ltr" className="visit-source-date">{d.day}</bdi>
                          <ul className="visit-pages">
                            <li><span>{ar ? 'ويب' : 'Web'}</span><span>{d.web}</span></li>
                            <li><span>{ar ? 'تطبيق' : 'App'}</span><span>{d.android}</span></li>
                          </ul>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {an && (
                <div className="admin-sources">
                  <h3>{ar ? 'الزوار والمسجلين' : 'Visitors and sign-ins'} <button className="quiet-button" onClick={() => void loadAnalytics()}>{ar ? 'تحديث' : 'Refresh'}</button></h3>
                  {/* Three of these numbers only start counting from the day the visitor id, the provider and the
                      session length were added. The date is printed above the table so a zero reads as "not
                      recorded yet" instead of looking like a broken counter. */}
                  <p><small>{ar
                    ? `من ${an.from}. الزوار بيتحسبوا بالمتصفح العشوائي اللي بيعمل لنفسه، والمسجلين بعدد الحسابات اللي دخلت. أي يوم قبل التاريخ ده الصفر فيه معناه مش متسجل، مش مفيش حد.`
                    : `From ${an.from}. Visitors are counted by the random id each browser makes for itself, sign-ins by the accounts that came in. A zero on a day before that date means not recorded yet, not nobody.`}</small></p>
                  <div className="visit-sources">
                    {an.days.map((d) => (
                      <div className="visit-source-day" key={d.day}>
                        <bdi dir="ltr" className="visit-source-date">{d.day}</bdi>
                        <ul className="visit-pages">
                          <li><span>{ar ? 'زوار' : 'Visitors'}</span><span>{d.visitors}</span></li>
                          {/* Accounts that signed in on this day, counted once each. The sum over the days is a
                              count of sign-ins, not of people, so the label says accounts, never people. */}
                          <li><span>{ar ? 'حسابات دخلت' : 'Accounts signed in'}</span><span>{d.signedIn}</span></li>
                          <li><span>{ar ? 'جوجل (ويب · تطبيق)' : 'Google (web · app)'}</span><span><bdi dir="ltr">{d.googleWeb} · {d.googleApp}</bdi></span></li>
                          <li><span>{ar ? 'مايكروسوفت (ويب · تطبيق)' : 'Microsoft (web · app)'}</span><span><bdi dir="ltr">{d.msWeb} · {d.msApp}</bdi></span></li>
                          <li><span>{ar ? 'مدة الجلسة' : 'Session length'}</span><span>{d.avgSessionMin === null ? '—' : <bdi dir="ltr">{`${d.avgSessionMin} ${ar ? 'دقيقة' : 'min'}`}</bdi>}</span></li>
                          <li><span>{ar ? 'آخر زيارة' : 'Last visit'}</span><span>{d.lastVisit ? <bdi dir="ltr">{d.lastVisit}</bdi> : '—'}</span></li>
                        </ul>
                      </div>
                    ))}
                  </div>
                  {an.people.length > 0 && (
                    <>
                      <h3>{ar ? 'آخر الجلسات' : 'Latest sessions'}</h3>
                      <ul className="visit-pages">
                        {an.people.slice(0, 20).map((p) => (
                          <li key={p.player}>
                            <span>{p.nick ?? '—'} · {p.provider === 'microsoft' ? 'Microsoft' : p.provider === 'google' ? 'Google' : p.provider === 'handshake' ? (ar ? 'كود التطبيق' : 'App code') : (ar ? 'مش معروف' : 'unknown')} · {p.door === 'android' ? (ar ? 'تطبيق' : 'app') : (ar ? 'ويب' : 'web')}</span>
                            <span><bdi dir="ltr">{p.lastMin === null ? '—' : `${p.lastMin} ${ar ? 'دقيقة' : 'min'}`}</bdi> · <bdi dir="ltr">{p.lastClock ?? '—'}</bdi></span>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </div>
              )}
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{ar ? 'الاسم والإيميل' : 'Name and email'}</th><th>{ar ? 'مصدر الدخول' : 'Signed in from'}</th><th>{ar ? 'أيام' : 'Days'}</th><th>{ar ? 'السلسلة الحالية' : 'Streak'}</th><th>{ar ? 'أطول سلسلة' : 'Best'}</th><th>{ar ? 'آخر زيارة' : 'Last visit'}</th><th>{ar ? 'آخر جلسة' : 'Last session'}</th></tr></thead>
                <tbody>{visits.players.map((v) => (
                  <tr key={v.id}>
                    <td>{v.nick}{v.email && <><br /><small><bdi dir="ltr">{v.email}</bdi></small></>}</td>
                    <td>{v.source === 'android' ? (ar ? 'التطبيق' : 'App') : v.source === 'web' ? (ar ? 'الويب' : 'Web') : (ar ? 'مش معروف' : 'Unknown')}{v.sourceInferred && <><br /><small>{ar ? 'مستنتج' : 'inferred'}</small></>}</td><td>{v.days}</td><td>{v.current}</td><td>{v.best}</td><td><bdi dir="ltr">{v.last}</bdi></td>
                    <td className="visit-session">{(visits.playerPages?.[v.id] ?? []).length === 0 ? <small>—</small> : (visits.playerPages[v.id]).map((pg, i) => <span key={i}><bdi dir="ltr">{pg.path}</bdi><em>{Math.round(pg.ms / 1000)}s</em></span>)}</td>
                  </tr>
                ))}</tbody></table></div>
              {visits.players.length === 0 && <p>{ar ? 'مفيش زيارات لسه.' : 'No visits yet.'}</p>}
              {(visits.topPages?.length ?? 0) > 0 && (
                <>
                  <h3>{ar ? 'أكتر صفحات بتتفتح' : 'Most opened pages'}</h3>
                  <ul className="visit-pages">{visits.topPages.map((p) => <li key={p.path}><bdi dir="ltr">{p.path}</bdi><span>{p.views}</span></li>)}</ul>
                  <h3>{ar ? 'آخر صفحة قبل ما يمشي' : 'Where people stop'}</h3>
                  <ul className="visit-pages">{visits.exits.map((p) => <li key={p.path}><bdi dir="ltr">{p.path}</bdi><span>{p.stops}</span></li>)}</ul>
                </>
              )}
            </>
          )}
          <h2>{ar ? `الشهر الحالي (${data.month})` : `This month (${data.month})`} <button className="quiet-button" onClick={() => copy(data.thisMonth)}>{ar ? 'نسخ' : 'Copy'}</button> <button className="quiet-button" onClick={() => void load()}>{ar ? 'تحديث' : 'Refresh'}</button></h2>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>#</th><th>{ar ? 'الاسم' : 'Name'}</th><th>{ar ? 'أحسن نتيجة' : 'Best'}</th><th>{ar ? 'ألعاب' : 'Games'}</th><th>{ar ? 'آخر لعب' : 'Last played'}</th><th /></tr></thead>
            <tbody>{data.thisMonth.map((r, i) => <tr key={`${r.nick}-${i}`}><td>{i + 1}</td><td>{r.nick}</td><td>{r.score}</td><td>{r.games}</td><td><Fmt t={r.last_at} /></td><td>{msgBtn(r.nick)}</td></tr>)}</tbody></table></div>
          {data.thisMonth.length === 0 && <p>{ar ? 'مفيش نتايج لسه.' : 'No scores yet.'}</p>}
          <h2>{ar ? 'أرشيف الشهور اللي فاتت (أعلى 50)' : 'Past months (top 50)'}</h2>
          <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{ar ? 'الشهر' : 'Month'}</th><th>{ar ? 'الاسم' : 'Name'}</th><th>{ar ? 'النتيجة' : 'Score'}</th><th /></tr></thead>
            <tbody>{data.archive.map((r, i) => <tr key={i}><td>{r.month}</td><td>{r.nick}</td><td>{r.score}</td><td>{msgBtn(r.nick)}</td></tr>)}</tbody></table></div>
          {data.archive.length === 0 && <p>{ar ? 'الأرشيف فاضي لحد أول مسح شهري.' : 'Empty until the first monthly wipe.'}</p>}
          {(data.messages?.length ?? 0) > 0 && (
            <>
              <h2>{ar ? 'الرسائل اللي اتبعتت' : 'Sent messages'}</h2>
              <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>{ar ? 'الاسم' : 'Name'}</th><th>{ar ? 'اتبعتت' : 'Sent'}</th><th>{ar ? 'اتشافت' : 'Seen'}</th></tr></thead>
                <tbody>{data.messages!.map((m, i) => <tr key={i}><td>{m.nick}</td><td><Fmt t={m.created} /></td><td>{m.seen_at ? <Fmt t={m.seen_at} /> : (ar ? 'لسه' : 'not yet')}</td></tr>)}</tbody></table></div>
            </>
          )}
        </>
      )}
    </section>
  );
}




// Messages sent from the site's contact form. They live in his own database; this list is the inbox,
// behind the same owner gate as the rest of this page.
type ContactMessage = { id: number; at: number; name: string; email: string | null; message: string; status: string };

function MessagesBox({ adminKey, ar }: { adminKey: string; ar: boolean }) {
  const [rows, setRows] = useState<ContactMessage[] | null>(null);
  const [unread, setUnread] = useState(0);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const res = await fetch('/api/admin/messages', { headers: { 'x-admin-key': adminKey } });
      const body = await res.json().catch(() => ({})) as { messages?: ContactMessage[]; unread?: number };
      if (res.ok && Array.isArray(body.messages)) { setRows(body.messages); setUnread(body.unread ?? 0); }
    } catch { /* stays as it was */ }
  }
  useEffect(() => { void load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(id: number, action: 'read' | 'delete') {
    setBusy(true);
    try {
      await fetch('/api/admin/message', { method: 'POST', headers: { 'x-admin-key': adminKey, 'content-type': 'application/json' }, body: JSON.stringify({ id, action }) });
      await load();
    } finally { setBusy(false); }
  }

  return (
    <div className="admin-block">
      <h2>{ar ? `رسايل الموقع${unread ? ` (${unread} جديد)` : ''}` : `Site messages${unread ? ` (${unread} new)` : ''}`}</h2>
      <button type="button" className="button" onClick={() => void load()} disabled={busy}>{ar ? 'تحديث' : 'Refresh'}</button>
      {rows === null ? <p className="admin-note">{ar ? 'بنقرأ الرسايل…' : 'Loading messages…'}</p>
        : rows.length === 0 ? <p className="admin-note">{ar ? 'مفيش رسايل لسه.' : 'No messages yet.'}</p>
          : (
            <table className="exam-table">
              <thead><tr><th>{ar ? 'الوقت' : 'When'}</th><th>{ar ? 'الاسم' : 'Name'}</th><th>{ar ? 'الإيميل' : 'Email'}</th><th>{ar ? 'الرسالة' : 'Message'}</th><th /></tr></thead>
              <tbody>
                {rows.map((m) => (
                  <tr key={m.id} className={m.status === 'new' ? 'is-new' : undefined}>
                    <td dir="ltr">{new Date(m.at).toISOString().slice(0, 16).replace('T', ' ')}</td>
                    <td>{m.name}</td>
                    <td dir="ltr">{m.email ?? ''}</td>
                    <td>{m.message}</td>
                    <td>
                      {m.status === 'new' && <button type="button" className="link-button" disabled={busy} onClick={() => void act(m.id, 'read')}>{ar ? 'اتقريت' : 'Mark read'}</button>}
                      <button type="button" className="link-button" disabled={busy} onClick={() => void act(m.id, 'delete')}>{ar ? 'امسح' : 'Delete'}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
    </div>
  );
}
