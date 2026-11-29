import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { fetchBoard, savedNick, type Entry, type Mode } from '../lib/leaderboardApi';
import { syncServerBest } from '../lib/serverBest';

// Hub for the four timed challenges: rules, your best, your rank this week and the top 3. Read-only: scores are only ever set through server tickets on each challenge page.
const CARDS: { mode: Mode; to: string; key: string; en: string; ar: string; ruleEn: string; ruleAr: string }[] = [
  { mode: 'sprint60', to: '/challenge', key: 'scilab-challenge-stats', en: '60-second challenge', ar: 'تحدي الـ 60 ثانية', ruleEn: 'Name as many slides as you can in 60 seconds.', ruleAr: 'سمّي أكبر عدد من الشرايح في 60 ثانية.' },
  { mode: 'tf', to: '/challenge/true-false', key: 'scilab-tf-stats', en: 'True or false', ar: 'صح ولا غلط', ruleEn: '45 seconds. +5 per right answer plus a streak bonus, -3 per wrong.', ruleAr: '45 ثانية. +5 لكل إجابة صح مع بونص للتتابع، و-3 لكل غلط.' },
  { mode: 'dept', to: '/challenge/department', key: 'scilab-dept-stats', en: 'Which department?', ar: 'الشريحة دي من أنهي قسم؟', ruleEn: '45 seconds. +8 per right answer plus a streak bonus, wrong costs nothing.', ruleAr: '45 ثانية. +8 لكل إجابة صح مع بونص للتتابع، والغلط مفيش عليه خصم.' },
  { mode: 'survival', to: '/challenge/survival', key: 'scilab-survival-stats', en: 'Survival', ar: 'البقاء', ruleEn: '3 lives, 10 seconds per question. Go as far as you can.', ruleAr: '3 فرص، و10 ثواني لكل سؤال. كمّل لأبعد نقطة.' },
];
const best = (key: string): number => { try { const v = JSON.parse(window.localStorage.getItem(key) ?? 'null') as { best?: unknown } | null; return typeof v?.best === 'number' ? v.best : 0; } catch { return 0; } };

export function ChallengesPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [boards, setBoards] = useState<Partial<Record<Mode, Entry[] | null>>>({});
  const [, bump] = useState(0);
  const nick = savedNick();
  useEffect(() => {
    let live = true;
    void syncServerBest().then((c) => { if (live && c) bump((n) => n + 1); });
    CARDS.forEach((c) => { void fetchBoard('week', c.mode).then((b) => { if (live) setBoards((p) => ({ ...p, [c.mode]: b })); }); });
    return () => { live = false; };
  }, []);
  return (
    <section className="page">
      <div className="eyebrow">{ar ? 'تحديات' : 'CHALLENGES'}</div>
      <h1>{ar ? 'التحديات' : 'Challenges'}</h1>
      <p className="lead">{ar ? 'اختار تحدي، العب، وشوف ترتيبك الأسبوع ده.' : 'Pick a challenge, play, and see your rank this week.'}</p>
      <div className="hub-grid">
        {CARDS.map((c) => {
          const board = boards[c.mode];
          const mine = nick && board ? board.findIndex((e) => e.nick === nick) : -1;
          const b = best(c.key);
          return (
            <article key={c.mode} className="hub-card">
              <h2>{ar ? c.ar : c.en}</h2>
              <p className="hub-rule">{ar ? c.ruleAr : c.ruleEn}</p>
              <dl className="hub-stats">
                <div><dt>{ar ? 'أحسن نتيجة ليك' : 'Your best'}</dt><dd>{b > 0 ? b : '-'}</dd></div>
                <div><dt>{ar ? 'ترتيبك الأسبوع ده' : 'Your rank this week'}</dt><dd>{mine >= 0 ? `#${mine + 1}` : '-'}</dd></div>
              </dl>
              <ol className="hub-top" aria-label={ar ? 'أعلى 3' : 'Top 3'}>
                {board === undefined && <li className="hub-muted">{ar ? 'بنحمّل...' : 'Loading...'}</li>}
                {board === null && <li className="hub-muted">{ar ? 'لوحة الشرف مش متاحة دلوقتي.' : 'Leaderboard not available right now.'}</li>}
                {board && board.length === 0 && <li className="hub-muted">{ar ? 'لسه محدش لعب الأسبوع ده.' : 'Nobody has played this week yet.'}</li>}
                {board && board.slice(0, 3).map((e, i) => <li key={`${e.nick}-${i}`}><span>{i + 1}. {e.nick}</span><b>{e.score}</b></li>)}
              </ol>
              <Link className="button" to={c.to}>{ar ? 'العب' : 'Play'}</Link>
            </article>
          );
        })}
      </div>
    </section>
  );
}
