import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';

// The founder's birthday, 10 January. The banner shows that day and only that day, and the gift is claimed
// by pressing the button. The server decides all of it: whether the day is today in Cairo, whether this
// account already has the gift, and what it grants. This component only asks and shows the answer.
type Birthday = {
  active: boolean; date: string; today: string;
  labelAr: string; labelEn: string;
  frame: string; title: { id: string; nameAr: string; howAr: string };
  claimed: boolean; canClaim: boolean; claimedAt: number | null;
};

export function BirthdayBanner() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [state, setState] = useState<Birthday | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/birthday')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: Birthday | null) => { if (alive && d && typeof d.active === 'boolean') setState(d); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  async function claim() {
    if (busy) return;
    setBusy(true); setErr('');
    try {
      const res = await fetch('/api/birthday/claim', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
      const body = await res.json().catch(() => ({})) as { ok?: boolean; already?: boolean; error?: string };
      if (body.ok) setState((s) => (s ? { ...s, claimed: true, canClaim: false } : s));
      else setErr(body.error === 'not_today' ? (ar ? 'الهدية بتتفتح يوم ١٠ يناير بس.' : 'The gift opens on 10 January only.') : (ar ? 'مش عارفين نستلمها دلوقتي، جرّب تاني.' : 'Could not claim it just now, try again.'));
    } catch {
      setErr(ar ? 'مفيش اتصال.' : 'No connection.');
    } finally { setBusy(false); }
  }

  // Nothing at all on any other day: the banner is not a countdown and it does not tease.
  if (!state || !state.active) return null;

  return (
    <div className="remind-banner" role="status">
      {/* The card opens where it stands: nothing covers the page, nothing moves under the reader's hand. */}
      <div className={'bday-card' + (opened || state.claimed ? ' is-open' : '')}>
        <button type="button" className="bday-lid" onClick={() => setOpened(true)} aria-expanded={opened || state.claimed} aria-controls="bday-card-body">
          <svg className="bday-mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path d="M4 20h16M5 20v-6h14v6M8 14v-3M12 14v-3M16 14v-3M8 11h8M8 8.5c0-1 1-1.4 1-2.2 0-.5-.3-.9-.8-1.3M12 8.5c0-1 1-1.4 1-2.2 0-.5-.3-.9-.8-1.3M16 8.5c0-1 1-1.4 1-2.2 0-.5-.3-.9-.8-1.3" />
          </svg>
          <span>{ar ? state.labelAr : state.labelEn}</span>
          <span className="bday-hint">{ar ? 'افتح الكارت' : 'Open the card'}</span>
        </button>
        <div className="bday-body" id="bday-card-body">
          <div className="bday-body-inner">
            <p>{ar
              ? 'النهاردة عيد ميلاد مؤسس مجهرك، والهدية إطار ولقب، مجانًا لكل اللي عنده حساب.'
              : "It is the Mijharak founder's birthday today, and the gift is a frame and a title, free for anyone with an account."}</p>
            {state.claimed
              ? <small>{ar ? `الهدية بقت عندك: إطار «عيد الميلاد» ولقب «${state.title.nameAr}».` : `The gift is yours: the birthday frame and the "${state.title.nameAr}" title.`}</small>
              : <button className="button button-primary" onClick={() => void claim()} disabled={busy || !state.canClaim}>{ar ? 'استلام الهدايا' : 'Claim the gifts'}</button>}
          </div>
        </div>
      </div>
      {err && <small role="alert">{err}</small>}
    </div>
  );
}
