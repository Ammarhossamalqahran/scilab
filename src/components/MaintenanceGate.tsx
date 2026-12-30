import { useEffect, useState, type ReactNode } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { fetchAppState, type AppState } from '../lib/appState';

// One screen over the whole app while the owner has maintenance switched on. It asks on start, and again
// whenever the app comes back to the front, which is the same moment the Android build reopens. Staff pass
// through, because the server says who is staff, and the screen clears by itself within a minute of the
// switch being turned off.
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState | null>(null);

  useEffect(() => {
    let alive = true;
    const check = () => {
      void fetchAppState().then((s) => { if (alive && s) setState(s); });
    };
    check();
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    // A phone that is already open is the case that matters: waiting for a resume can be minutes. While the
    // page is visible it asks every ten seconds, which with the server's five-second cache is a switch that
    // lands in about a quarter of a minute at worst and usually under ten seconds.
    const tick = window.setInterval(() => { if (document.visibilityState === 'visible') check(); }, 10_000);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', check);
    window.addEventListener('pageshow', check);
    return () => {
      alive = false;
      window.clearInterval(tick);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', check);
      window.removeEventListener('pageshow', check);
    };
  }, []);

  // The panel is never covered by the maintenance screen. That is the difference between a switch and a trap:
  // a staff member whose browser has no session at that moment - a different profile, a cleared cookie, another
  // host - would otherwise have no way to sign in, because the screen replaces the whole app including the door.
  // /admin is always served, its sign-in always works, and every /api/admin route is exempt on the server.
  const onPanel = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin');
  const blocked = !!state?.enabled && !state.exempt && !onPanel;
  useEffect(() => {
    if (!blocked) return;
    const id = window.setInterval(() => {
      void fetchAppState().then((s) => { if (s) setState(s); });
    }, 10_000);
    return () => window.clearInterval(id);
  }, [blocked]);

  if (blocked) return <MaintenanceScreen messageAr={state!.messageAr} />;
  return <>{children}</>;
}

function MaintenanceScreen({ messageAr }: { messageAr: string }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  return (
    <div className="maintenance-screen" role="alert">
      <div className="maintenance-mark" aria-hidden="true">
        <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M24 6l16 6v12c0 9-6.8 15.6-16 18C14.8 39.6 8 33 8 24V12z" />
          <path d="M17 24l5 5 9-10" />
        </svg>
      </div>
      <div className="eyebrow">{ar ? 'صيانة' : 'MAINTENANCE'}</div>
      <h1 className="maintenance-title">{ar ? 'الموقع في صيانة' : 'The site is under maintenance'}</h1>
      <p className="maintenance-text">{messageAr}</p>
      <p className="maintenance-hint">{ar ? 'الصفحة هتفتح لوحدها أول ما الصيانة تخلص.' : 'This page opens by itself as soon as maintenance ends.'}</p>
      <button type="button" className="button" onClick={() => window.location.reload()}>{ar ? 'جرّب تاني' : 'Try again'}</button>
      <p className="maintenance-staff">
        <a href="/admin">{ar ? 'لو انت من الإدارة، ادخل من هنا' : 'If you run this site, sign in here'}</a>
      </p>
    </div>
  );
}
