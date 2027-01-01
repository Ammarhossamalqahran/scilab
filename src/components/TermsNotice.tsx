import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { playerId } from '../lib/leaderboardApi';
import { fetchTermsNotice, giveConsent, myConsent, useAgreedTerms } from '../lib/terms';
import { ConsentLine } from './ConsentLine';

// Two jobs, both quiet, both in the banner slot at the top of the page: announce a change that has been dated but
// is not in force yet, and ask an account that agreed to older words to agree once more. Nothing is blocked.
export function TermsNotice() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [version, setVersion] = useState('');
  const [notice, setNotice] = useState<{ version: string; date: string | null } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const agreed = useAgreedTerms();
  useEffect(() => {
    void fetchTermsNotice().then(setNotice);
    if (!playerId()) return;
    void myConsent().then((state) => { if (state && !state.agreed) setVersion(state.version); });
  }, []);
  async function agree() {
    setBusy(true); setErr('');
    const ok = await giveConsent(version);
    if (ok) setVersion('');
    else setErr(ar ? 'مش عارفين نسجّلها دلوقتي، جرّب تاني.' : 'Could not record it just now, try again.');
    setBusy(false);
  }
  if (!notice && !version) return null;
  return (
    <div className="remind-banner" role="status">
      {notice && (
        <p>{ar
          ? `الشروط هتتغير: النسخة ${notice.version}${notice.date ? ` بتاريخ ${notice.date}` : ''}.`
          : `The terms are changing: version ${notice.version}${notice.date ? `, dated ${notice.date}` : ''}.`}</p>
      )}
      {version && <p>{ar ? `شروط الاستخدام اتغيرت (نسخة ${version}).` : `The terms of use have changed (version ${version}).`}</p>}
      {version && <ConsentLine version={version} />}
      {version && <button className="button button-primary" onClick={() => void agree()} disabled={busy || !agreed}>{ar ? 'أوافق على النسخة الجديدة' : 'Agree to the new version'}</button>}
      {err && <small role="alert">{err}</small>}
    </div>
  );
}
