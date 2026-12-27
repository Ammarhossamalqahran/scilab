import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { msAvailable, startMicrosoft } from '../lib/msAuth';

// The university account button. It only appears once the Microsoft app registration exists, so a site
// without one never shows a button that cannot work.
export function MsButton() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { void msAvailable().then(setOn); }, []);
  if (!on) return null;
  return (
    <button
      type="button"
      className="button ms-btn"
      disabled={busy}
      onClick={() => { setBusy(true); void startMicrosoft().then((ok) => { if (!ok) setBusy(false); }); }}
    >
      {ar ? 'الدخول بحساب الجامعة (مايكروسوفت)' : 'Sign in with your university account (Microsoft)'}
    </button>
  );
}
