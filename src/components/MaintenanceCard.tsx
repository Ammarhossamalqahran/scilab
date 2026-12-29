import { useEffect, useState } from 'react';
import { DEFAULT_MAINTENANCE_AR, fetchAppState } from '../lib/appState';

// The switch, at the top of the panel because it is the one thing that may be needed in a hurry. It reads the
// same public state the app reads, so what it shows is what a student sees, and it writes through the panel
// gate with whichever credential opened the panel.
export function MaintenanceCard({ adminKey, ar }: { adminKey: string; ar: boolean }) {
  const [on, setOn] = useState<boolean | null>(null);
  const [message, setMessage] = useState(DEFAULT_MAINTENANCE_AR);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  useEffect(() => {
    void fetchAppState().then((s) => {
      if (!s) return;
      setOn(s.enabled);
      setMessage(s.messageAr);
    });
  }, []);

  async function flip(enabled: boolean) {
    setBusy(true); setNote('');
    try {
      const res = await fetch('/api/admin/maintenance', {
        method: 'POST',
        headers: { 'x-admin-key': adminKey, 'content-type': 'application/json' },
        body: JSON.stringify({ enabled, messageAr: message.trim() || DEFAULT_MAINTENANCE_AR }),
      });
      const body = await res.json().catch(() => ({})) as { maintenance?: { enabled?: boolean; messageAr?: string }; error?: string };
      if (!res.ok || !body.maintenance) {
        setNote(res.status === 403 ? (ar ? 'الجلسة مش مسموحة بالحاجة دي.' : 'This session is not allowed to do that.') : (ar ? 'ماتغيّرش. جرّب تاني.' : 'Could not change it. Try again.'));
        return;
      }
      setOn(body.maintenance.enabled === true);
      if (body.maintenance.messageAr) setMessage(body.maintenance.messageAr);
      setNote(body.maintenance.enabled ? (ar ? 'الصيانة شغالة. الطلبة مش هيعرفوا يفتحوا، وانت بتعدي عادي.' : 'Maintenance is on. Students are stopped; you pass through.') : (ar ? 'الموقع رجع شغال للكل.' : 'The site is open to everyone again.'));
    } catch {
      setNote(ar ? 'مفيش اتصال.' : 'No connection.');
    }
    setBusy(false);
  }

  return (
    <div className={`admin-msg maintenance-card${on ? ' is-on' : ''}`}>
      <b>{ar ? 'وضع الصيانة' : 'Maintenance mode'}</b>
      <p>
        {ar
          ? 'لما تشغّله، أي حد بيفتح الموقع أو التطبيق بيشوف رسالة الصيانة وبيقف. أنت والدكاترة ومدير الجامعة بتعدّوا عادي، فالسويتش نفسه ما يقفلش عليك اللوحة.'
          : 'While it is on, anyone opening the site or the app sees the maintenance message and is stopped. You, doctors and university admins pass through, so the switch cannot lock you out of the panel.'}
      </p>
      <label className="maintenance-field">
        <span>{ar ? 'الرسالة اللي بتظهر للطلبة' : 'The message students see'}</span>
        <textarea value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} dir="rtl" rows={2} />
      </label>
      <div className="maintenance-actions">
        {on === null
          ? <span className="maintenance-state">{ar ? 'بقرأ الحالة...' : 'Reading state...'}</span>
          : on
            ? <button className="button button-primary" disabled={busy} onClick={() => void flip(false)}>{ar ? 'رجّع الموقع شغال' : 'Turn maintenance off'}</button>
            : <button className="button" disabled={busy} onClick={() => void flip(true)}>{ar ? 'شغّل الصيانة' : 'Turn maintenance on'}</button>}
        {on !== null && <span className={`maintenance-state${on ? ' is-on' : ''}`}>{on ? (ar ? 'شغالة دلوقتي' : 'On right now') : (ar ? 'الموقع شغال' : 'The site is open')}</span>}
      </div>
      {note && <small role="status">{note}</small>}
    </div>
  );
}
