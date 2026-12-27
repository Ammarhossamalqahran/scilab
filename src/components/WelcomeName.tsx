import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { checkNick, updateProfile, saveAvatar, NICK_OK, saveNick, savedNick, signedIn } from '../lib/leaderboardApi';
import { AVATARS, Avatar } from '../data/avatars';
import { PhotoPicker } from './PhotoPicker';
import { GoogleButton } from './GoogleButton';
import { MsButton } from './MsButton';
import { LogoMark } from './LogoMark';

const KEY = 'scilab-welcome';
const seen = () => { try { return window.localStorage.getItem(KEY) !== null || savedNick() !== ''; } catch { return true; } };

// Shown once, the first time the site opens. An account is a Google account now: there is no personal
// code to save, because a name alone is no longer an identity. Skipping is allowed and not asked again.
export function WelcomeName() {
  const { locale, setLocale } = usePreferences();
  const ar = locale === 'ar';
  const [open, setOpen] = useState(() => !seen());
  const [name, setName] = useState('');
  const [msg, setMsg] = useState<'' | 'bad' | 'taken' | 'google'>('');
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'name' | 'photo' | 'avatar'>('name');
  const [pick, setPick] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { if (open) input.current?.focus(); }, [open, step]);
  useEffect(() => {
    const on = () => { setStep('name'); setName(''); setMsg(''); setOpen(true); };
    window.addEventListener('scilab-open-welcome', on);
    return () => window.removeEventListener('scilab-open-welcome', on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') skip(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  if (!open) return null;

  function skip() { try { window.localStorage.setItem(KEY, 'skipped'); } catch { /* ignored */ } setOpen(false); }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!NICK_OK.test(clean)) { setMsg('bad'); return; }
    // The name lives on an account, so a Google sign-in has to come first.
    if (!signedIn()) { setMsg('google'); return; }
    setBusy(true);
    const free = await checkNick(clean);
    if (free === 'taken') { setBusy(false); setMsg('taken'); return; }
    const r = await updateProfile({ nick: clean });
    setBusy(false);
    if (!r.ok) {
      if (r.reason === 'nick_taken') setMsg('taken');
      else if (r.reason === 'bad_nick') setMsg('bad');
      else if (r.reason === 'no_profile') setMsg('google');
      else setMsg('google');
      return;
    }
    saveNick(r.nick || clean);
    try { window.localStorage.setItem(KEY, 'named'); } catch { /* ignored */ }
    setStep('photo');
  }

  return (
    <div className="welcome-backdrop" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <form className="welcome-card" onSubmit={step === 'photo' || step === 'avatar' ? (e) => e.preventDefault() : submit}>
        <div className="welcome-hero" aria-hidden="true">
          <span className="welcome-ring welcome-ring--a" /><span className="welcome-ring welcome-ring--b" /><span className="welcome-ring welcome-ring--c" />
          <LogoMark />
        </div>
        <button type="button" className="welcome-lang" onClick={() => setLocale(ar ? 'en' : 'ar')}>{ar ? 'EN' : 'ع'}</button>
        {step === 'photo' ? (
          <div className="welcome-body">
            <h2 id="welcome-title">{ar ? 'تحب تحط صورتك؟' : 'Want to add your photo?'}</h2>
            <p>{ar ? 'الصورة بتظهرلك على طول. وبتظهر للناس في الترتيب بعد ما صاحب الموقع يوافق عليها.' : 'You see your photo right away. Others see it on the leaderboard only after the site owner approves it.'}</p>
            <PhotoPicker onDone={() => setOpen(false)} />
            <button type="button" className="button welcome-go" onClick={() => setStep('avatar')}>{ar ? 'لا، هختار شخصية' : 'No, pick a character'}</button>
          </div>
        ) : step === 'avatar' ? (
          <div className="welcome-body">
            <h2 id="welcome-title">{ar ? 'اختار شخصيتك' : 'Pick your character'}</h2>
            <div className="avatar-grid" role="listbox" aria-label={ar ? 'الشخصيات' : 'Characters'}>
              {AVATARS.map((a) => (
                <button type="button" key={a.id} role="option" aria-selected={pick === a.id} className={`avatar-pick${pick === a.id ? ' is-picked' : ''}`} onClick={() => setPick(a.id)}>
                  <Avatar id={a.id} size={48} /><span>{a.label[ar ? 'ar' : 'en']}</span>
                </button>
              ))}
            </div>
            <button type="button" className="button button-primary welcome-go" onClick={() => { const id = pick || 'cell'; saveAvatar(id); void updateProfile({ avatar: id }); setOpen(false); }}>{ar ? 'خلاص' : 'Finish'}</button>
          </div>
        ) : (
        <div className="welcome-body">
          <h2 id="welcome-title">{ar ? 'أهلاً بيك في مجهرك' : 'Welcome to Mijharak'}</h2>
          <p>{ar ? 'سجّل بجوجل عشان نتايجك وتقدمك يفضلوا معاك على أي جهاز. تقدر تتفرج على الشرائح من غير تسجيل.' : 'Sign in with Google so your scores and progress follow you to any device. You can browse the slides without signing in.'}</p>
          <GoogleButton mode="welcome" />
          <MsButton />
          <small className="welcome-gnote">{ar ? 'بنحفظ إيميل حسابك واسمك مع حسابك عشان نتايجك وتقدمك يفضلوا معاك على أي جهاز. مابناخدش صورتك، وتقدر تغيّر الاسم بعدين.' : 'We keep your account email and name with your account so your scores and progress follow you to any device. We do not take your photo, and you can change the name later.'}</small>
          <div className="welcome-or" aria-hidden="true"><span>{ar ? 'أو' : 'or'}</span></div>
          <input ref={input} value={name} maxLength={16} onChange={(e) => { setName(e.target.value); setMsg(''); }} placeholder={ar ? 'اسمك على لوحة الشرف' : 'Your leaderboard name'} aria-label={ar ? 'اسمك' : 'Your name'} autoComplete="nickname" />
          {msg === 'bad' && <small>{ar ? 'الاسم لازم 2 لـ 16 حرف أو رقم.' : 'Use 2 to 16 letters or numbers.'}</small>}
          {msg === 'taken' && <small>{ar ? 'الاسم ده مأخوذ. جرب اسم تاني (مثلاً زوّد رقم).' : 'That name is taken. Try another (for example add a number).'}</small>}
          {msg === 'google' && <small>{ar ? 'سجّل بجوجل الأول، وبعدها اختار اسمك.' : 'Sign in with Google first, then pick your name.'}</small>}
          <button type="submit" className="button button-primary welcome-go" disabled={busy}>{ar ? 'استخدم الاسم ده' : 'Use this name'}</button>
          <button type="button" className="welcome-skip" onClick={skip}>{ar ? 'تخطّى' : 'Skip'}</button>
        </div>
        )}
      </form>
    </div>
  );
}
