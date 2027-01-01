import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { playerId } from '../lib/leaderboardApi';
import { giveConsent, myConsent, useAgreedTerms } from '../lib/terms';
import { ConsentLine } from './ConsentLine';

// When the terms change, an account that agreed to an older version is asked once, where it already is, instead of
// waiting for its next sign-in. Nothing is blocked: the site keeps working, the line stays until it is answered.
export function TermsNotice() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [version, setVersion] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const agreed = useAgreedTerms();
  useEffect(() => {
    if (!playerId()) return;
    void myConsent().then((state) => { if (state && !state.agreed) setVersion(state.version); });
  }, []);
  if (!version) return null;
  async function agree() {
    setBusy(true); setErr('');
    const ok = await giveConsent(version);
    if (ok) setVersion('');
    else setErr(ar ? 'مش عارفين نسجّلها دلوقتي، جرّب تاني.' : 'Could not record it just now, try again.');
    setBusy(false);
  }
  return (
    <div className="remind-banner" role="status">
      <p>{ar ? `شروط الاستخدام اتغيرت (نسخة ${version}).` : `The terms of use have changed (version ${version}).`}</p>
      <ConsentLine version={version} />
      <button className="button button-primary" onClick={() => void agree()} disabled={busy || !agreed}>{ar ? 'أوافق على النسخة الجديدة' : 'Agree to the new version'}</button>
      {err && <small role="alert">{err}</small>}
    </div>
  );
}
