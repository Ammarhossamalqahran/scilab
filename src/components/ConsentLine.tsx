import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { fetchTermsVersion, setAgreedTerms, TERMS_PATH, useAgreedTerms } from '../lib/terms';

// The line above the sign-in buttons: a tick that must be given before either provider will start. It opens the
// full terms in a new tab so the sign-in page is still there when the reader comes back.
export function ConsentLine({ version: given }: { version?: string }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [version, setVersion] = useState(given ?? '');
  const agreed = useAgreedTerms();
  useEffect(() => { if (!given) void fetchTermsVersion().then(setVersion); }, [given]);
  return (
    <div className="consent-line">
      <label>
        <input
          type="checkbox"
          checked={!!agreed && (!version || agreed === version)}
          disabled={!version}
          onChange={(e) => setAgreedTerms(e.target.checked, version)}
        />
        <span>
          {ar ? 'قريت ' : 'I have read the '}
          <a href={TERMS_PATH} target="_blank" rel="noreferrer">{ar ? 'شروط الاستخدام' : 'terms of use'}</a>
          {ar ? ' وموافق عليها، وإني داخل الموقع على مسؤوليتي.' : ', I agree to them, and I use the site at my own risk.'}
        </span>
      </label>
      {/* The version is printed exactly as the server sends it: bdi keeps the Arabic paragraph from reordering it. */}
      {version && <small>{ar ? 'نسخة الشروط: ' : 'Terms version: '}<bdi dir="ltr">{version}</bdi></small>}
    </div>
  );
}
