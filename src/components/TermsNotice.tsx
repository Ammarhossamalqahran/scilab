import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { playerId } from '../lib/leaderboardApi';
import { fetchTermsNotice, giveConsent, myConsent, useAgreedTerms } from '../lib/terms';
import { ConsentLine } from './ConsentLine';

// A round in progress: a timed round, a spot test, or any page that says so with data-live-round. While one runs the
// changed-terms notice waits, so an attempt is never interrupted and no answer is ever covered by a scrim.
function roundIsLive(): boolean {
  if (typeof document === 'undefined') return false;
  const body = document.body.classList;
  if (body.contains('timed-round') || body.contains('spot-live')) return true;
  return !!document.querySelector('[data-live-round="1"]');
}

// Two jobs, both in the banner slot: announce a change that is dated but not in force yet, and ask an account that
// agreed to older words to agree once more. When the server says the answer is blocking, the ask is a scrim over the
// page with one live control; the page underneath is never unmounted, so agreeing puts the reader back exactly where
// they were. A round in progress is never covered: the ask waits for it to end.
export function TermsNotice() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [ask, setAsk] = useState<{ version: string; blocking: boolean } | null>(null);
  const [notice, setNotice] = useState<{ version: string; date: string | null } | null>(null);
  const [live, setLive] = useState(roundIsLive);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const agreed = useAgreedTerms();
  const goRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    void fetchTermsNotice().then(setNotice);
    if (!playerId()) return;
    void myConsent().then((state) => { if (state && !state.agreed) setAsk({ version: state.version, blocking: state.blocking !== false }); });
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => setLive(roundIsLive()), 2000);
    return () => window.clearInterval(id);
  }, []);

  const blocking = !!ask && ask.blocking && !live;
  useEffect(() => { if (blocking) goRef.current?.focus(); }, [blocking]);

  async function agree() {
    if (!ask) return;
    setBusy(true); setErr('');
    const ok = await giveConsent(ask.version);
    if (ok) setAsk(null);
    else setErr(ar ? 'مش عارفين نسجّلها دلوقتي، جرّب تاني.' : 'Could not record it just now, try again.');
    setBusy(false);
  }

  if (!notice && !ask) return null;

  if (blocking) {
    return (
      <div className="terms-scrim">
        <div className="terms-scrim-card" role="dialog" aria-modal="true" aria-label={ar ? 'شروط الاستخدام' : 'Terms of use'}>
          <p><strong>{ar ? 'شروط الاستخدام اتغيرت (نسخة ' : 'The terms of use have changed (version '}<bdi dir="ltr">{ask.version}</bdi>{ar ? ').' : ').'}</strong></p>
          <p>{ar ? 'لازم توافق على النسخة الجديدة قبل ما تكمّل.' : 'Agree to the new version before you carry on.'}</p>
          <ConsentLine version={ask.version} />
          <button ref={goRef} className="button button-primary" onClick={() => void agree()} disabled={busy || !agreed}>{ar ? 'أوافق على النسخة الجديدة' : 'Agree to the new version'}</button>
          {err && <small role="alert">{err}</small>}
        </div>
      </div>
    );
  }

  return (
    <div className="remind-banner" role="status">
      {notice && (
        <p>{ar
          ? <>الشروط هتتغير: النسخة <bdi dir="ltr">{notice.version}</bdi>{notice.date ? <> بتاريخ <bdi dir="ltr">{notice.date}</bdi></> : null}.</>
          : <>The terms are changing: version <bdi dir="ltr">{notice.version}</bdi>{notice.date ? <>, dated <bdi dir="ltr">{notice.date}</bdi></> : null}.</>}</p>
      )}
      {ask && <p>{ar ? 'شروط الاستخدام اتغيرت (نسخة ' : 'The terms of use have changed (version '}<bdi dir="ltr">{ask.version}</bdi>{ar ? ').' : ').'}</p>}
      {ask && <ConsentLine version={ask.version} />}
      {ask && <button className="button button-primary" onClick={() => void agree()} disabled={busy || !agreed}>{ar ? 'أوافق على النسخة الجديدة' : 'Agree to the new version'}</button>}
      {err && <small role="alert">{err}</small>}
    </div>
  );
}
