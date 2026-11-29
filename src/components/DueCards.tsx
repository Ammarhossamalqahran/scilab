import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { dueIds, mirrorDue, readCards } from '../data/flashcards';
import { currentState, enableReminders, type PushState } from '../lib/pushReminders';

// Home-page nudge: how many missed slides are due for review today. Reads the review list that is already
// kept on this device (flashcards in localStorage). Stores nothing new and sends nothing.
export function DueCards() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [n] = useState(() => dueIds(readCards()).length);
  const [hidden, setHidden] = useState(false);
  const [state, setState] = useState<PushState>('unsupported');
  const [note, setNote] = useState('');
  useEffect(() => { void currentState().then(setState); void mirrorDue(); }, []);
  async function remind() {
    setNote('');
    try { const st = await enableReminders(ar ? 'ar' : 'en'); setState(st); void mirrorDue(); if (st === 'on') setNote(ar ? 'تمام. هيجيلك إشعار يومي.' : 'Done. You will get a daily notification.'); }
    catch { setNote(ar ? 'ماقدرناش نفعّل الإشعارات دلوقتي.' : 'Could not turn notifications on right now.'); }
  }
  if (n === 0 || hidden) return null;
  return (
    <div className="due-cards" role="status">
      <span>{ar ? `عندك ${n} شريحة غلطت فيها ووقت مراجعتها جه.` : `${n} slide${n === 1 ? '' : 's'} you missed ${n === 1 ? 'is' : 'are'} due for review.`}</span>
      <Link className="button button-primary" to="/study?scope=weak">{ar ? 'راجعها دلوقتي' : 'Review now'}</Link>
      {state === 'off' && <button type="button" className="quiet-button" onClick={remind}>{ar ? 'ذكّرني بإشعار يومي' : 'Remind me with a daily notification'}</button>}
      {state === 'on' && !note && <small>{ar ? 'الإشعار اليومي شغّال: هيقولك لو فيه شرائح مستحقة.' : 'Daily notification is on: it will tell you when slides are due.'}</small>}
      {state === 'needs-install' && <small>{ar ? 'على الآيفون: ضيف الموقع للشاشة الرئيسية وافتحه من هناك الأول.' : 'On iPhone: add the site to your Home Screen and open it from there first.'}</small>}
      {note && <small>{note}</small>}
      <button type="button" className="quiet-button" onClick={() => setHidden(true)}>{ar ? 'إخفاء' : 'Hide'}</button>
    </div>
  );
}
