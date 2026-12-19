import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';

// navigator.onLine plus the browser's online/offline events, so a student who loses the connection
// hears it from the site itself and not from a page that quietly stops answering.
export function useOnline(): boolean {
  const [online, setOnline] = useState(() => { try { return navigator.onLine !== false; } catch { return true; } });
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return online;
}

// The badge lives in the top bar, which has a fixed height and is outside the page, so it never
// pushes the layout and never sits over what the student is reading.
export function OfflineBadge({ online }: { online: boolean }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  if (online) return null;
  return (
    <span
      className="net-badge"
      role="status"
      aria-live="polite"
      title={ar ? 'مفيش إنترنت دلوقتي. اللي اتحفظ أوفلاين بيفضل شغّال.' : 'No internet right now. What is saved offline still works.'}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18" /><path d="M8.5 15.6a5 5 0 0 1 7 0" /><path d="M5 12.2a10 10 0 0 1 3.4-2.2M19 12.2a10 10 0 0 0-6-2.9" /><path d="M12 19h.01" /></svg>
      <span className="net-badge-label">{ar ? 'أوفلاين' : 'Offline'}</span>
    </span>
  );
}
