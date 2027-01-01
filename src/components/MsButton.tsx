import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { msAvailable, startMicrosoft } from '../lib/msAuth';
import { useAgreedTerms } from '../lib/terms';

// The university account button. It is always there: with the app registration it starts the real
// sign-in, and without it, it goes to a short page that says the feature is being added. That page checks
// again and lets the visitor straight through once the registration exists.
export function MsButton() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const agreed = useAgreedTerms();
  const nav = useNavigate();
  useEffect(() => { void msAvailable().then(setOn); }, []);
  return (
    <button
      type="button"
      className="button ms-btn"
      disabled={busy || !agreed}
      onClick={() => {
        if (on === false) { nav('/auth/ms'); return; }
        setBusy(true);
        void startMicrosoft().then((ok) => { if (!ok) { setBusy(false); nav('/auth/ms'); } });
      }}
    >
      {ar ? 'الدخول بحساب الجامعة (مايكروسوفت)' : 'Sign in with your university account (Microsoft)'}
    </button>
  );
}
