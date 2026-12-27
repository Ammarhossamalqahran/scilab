import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { savedNick } from '../lib/leaderboardApi';
import { GoogleButton } from './GoogleButton';
import { MsButton } from './MsButton';
import { LogoMark } from './LogoMark';

const KEY = 'scilab-welcome';
const seen = () => { try { return window.localStorage.getItem(KEY) !== null || savedNick() !== ''; } catch { return true; } };

// Shown once, the first time the site opens. An account is the only way in: there is no name to type,
// because a name alone is not an identity. The leaderboard name comes from the account after sign-in and
// can be changed from the profile. Skipping is allowed, and browsing stays open.
export function WelcomeName() {
  const { locale, setLocale } = usePreferences();
  const ar = locale === 'ar';
  const [open, setOpen] = useState(() => !seen());

  useEffect(() => {
    const on = () => setOpen(true);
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

  return (
    <div className="welcome-backdrop" role="dialog" aria-modal="true" aria-labelledby="welcome-title">
      <div className="welcome-card">
        <div className="welcome-hero" aria-hidden="true">
          <span className="welcome-ring welcome-ring--a" /><span className="welcome-ring welcome-ring--b" /><span className="welcome-ring welcome-ring--c" />
          <LogoMark />
        </div>
        <button type="button" className="welcome-lang" onClick={() => setLocale(ar ? 'en' : 'ar')}>{ar ? 'EN' : 'ع'}</button>
        <div className="welcome-body">
          <h2 id="welcome-title">{ar ? 'أهلاً بيك في مجهرك' : 'Welcome to Mijharak'}</h2>
          <p>{ar ? 'سجّل بحسابك عشان نتايجك وتقدمك يفضلوا معاك على أي جهاز. تقدر تتفرج على الشرائح من غير تسجيل.' : 'Sign in with your account so your scores and progress follow you to any device. You can browse the slides without signing in.'}</p>
          <GoogleButton mode="welcome" />
          <MsButton />
          <small className="welcome-gnote">{ar ? 'بنحفظ إيميل حسابك واسمك مع حسابك عشان نتايجك وتقدمك يفضلوا معاك على أي جهاز. مابناخدش صورتك، وتقدر تغيّر الاسم بعدين من البروفايل.' : 'We keep your account email and name with your account so your scores and progress follow you to any device. We do not take your photo, and you can change the name later from your profile.'}</small>
          <p className="welcome-privacy"><a href="/privacy">{ar ? 'بنحفظ إيه عنك؟' : 'What we keep about you'}</a></p>
          <button type="button" className="welcome-skip" onClick={skip}>{ar ? 'تخطّى' : 'Skip'}</button>
        </div>
      </div>
    </div>
  );
}
