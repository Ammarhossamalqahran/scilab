import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { GOAL_CHOICES, readToday, setGoal, type Today } from '../data/dailyGoal';
import { currentState, enableReminders, type PushState } from '../lib/pushReminders';

// The daily goal: how many slides the student has answered today against the target they chose. It is
// the in-app half of the reminder; the daily push notification that already exists is what reaches the
// phone when the app is closed.
export function DailyGoalCard() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [today, setToday] = useState<Today>(readToday);
  const [push, setPush] = useState<PushState>('unsupported');
  const [note, setNote] = useState('');
  useEffect(() => { void currentState().then(setPush); }, []);
  const done = today.count >= today.goal;
  const pct = Math.min(100, Math.round((today.count / today.goal) * 100));

  async function remind() {
    setNote('');
    try {
      const st = await enableReminders(ar ? 'ar' : 'en');
      setPush(st);
      if (st === 'on') setNote(ar ? 'تمام. هيجيلك إشعار يومي.' : 'Done. You will get a daily notification.');
    } catch { setNote(ar ? 'ماقدرناش نفعّل الإشعارات دلوقتي.' : 'Could not turn notifications on right now.'); }
  }

  return (
    <section className="daily-goal" aria-label={ar ? 'هدف النهارده' : "Today's goal"}>
      <div className="daily-goal-head">
        <b>{ar ? 'هدف النهارده' : "Today's goal"}</b>
        <span>{ar ? `${today.count} من ${today.goal} شريحة` : `${today.count} of ${today.goal} slides`}</span>
      </div>
      <div className="daily-goal-bar" role="img" aria-label={`${pct}%`}><span style={{ width: `${pct}%` }} /></div>
      <p className="daily-goal-line">
        {done
          ? (ar ? 'خلصت هدف النهارده. أي مراجعة زيادة بتبقى فرق.' : "Today's goal is done. Anything more is a bonus.")
          : (ar ? `باقي ${today.goal - today.count} شريحة على الهدف.` : `${today.goal - today.count} slides to go.`)}
      </p>
      <div className="daily-goal-actions">
        <Link className="button button-primary" to="/study">{ar ? 'ذاكر دلوقتي' : 'Study now'}</Link>
        <label className="daily-goal-set">
          <span>{ar ? 'الهدف' : 'Goal'}</span>
          <select value={today.goal} onChange={(e) => setToday(setGoal(Number(e.target.value)))} aria-label={ar ? 'هدف اليوم' : 'Daily goal'}>
            {GOAL_CHOICES.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        {push === 'off' && <button type="button" className="quiet-button" onClick={remind}>{ar ? 'ذكّرني كل يوم' : 'Remind me daily'}</button>}
        {push === 'on' && <small>{ar ? 'الإشعار اليومي شغّال.' : 'Daily notification is on.'}</small>}
        {push === 'needs-install' && <small>{ar ? 'على الآيفون: ضيف الموقع للشاشة الرئيسية الأول.' : 'On iPhone: add the site to your Home Screen first.'}</small>}
        {note && <small>{note}</small>}
      </div>
    </section>
  );
}
