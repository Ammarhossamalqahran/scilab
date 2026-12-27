import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { FramedAvatar } from './FramedAvatar';
import { fetchBoard, photoUrl, type Entry, type Mode } from '../lib/leaderboardApi';

// Leaderboard for one game mode. `refreshKey` changes after a score is posted.
// The board is one block of a page, so a failed request stays inside the block: the student keeps
// the tabs and gets the reason plus a retry, and the page around it is untouched.
export function LeaderboardBoard({ mode, refreshKey }: { mode: Mode; refreshKey: string }) {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [board, setBoard] = useState<Entry[] | null>(null);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setDone(false);
    setFailed(false);
    void fetchBoard(period, mode).then((b) => {
      if (!live) return;
      setBoard(b);
      setFailed(b === null);
      setDone(true);
    });
    return () => { live = false; };
  }, [period, mode, refreshKey, attempt]);
  return (
    <>
      {!done && (
        <section className="chal-board" aria-busy="true" aria-label={ar ? 'بنحمّل لوحة الشرف' : 'Loading the leaderboard'}>
          <div className="skeleton-line skeleton-title" />
          <div className="skeleton-rows">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="skeleton-line" />)}</div>
        </section>
      )}
      {done && (
        <section className="chal-board">
          <div className="chal-board-head">
            <h2 className="chal-sub">{ar ? 'لوحة الشرف' : 'Leaderboard'}</h2>
            <div className="chal-tabs">
              <button className={period === 'week' ? 'is-active' : ''} onClick={() => setPeriod('week')}>{ar ? 'الأسبوع' : 'This week'}</button>
              <button className={period === 'all' ? 'is-active' : ''} onClick={() => setPeriod('all')}>{ar ? 'كل الأوقات' : 'All time'}</button>
            </div>
          </div>
          {failed ? (
            <p className="chal-board-error" role="alert">
              <span>{ar ? 'لوحة الشرف مش راجعة دلوقتي. يمكن النت قطع.' : "The leaderboard didn't load. Your connection may have dropped."}</span>
              <button type="button" className="quiet-button chal-retry" onClick={() => setAttempt((n) => n + 1)}>{ar ? 'جرّب تاني' : 'Try again'}</button>
            </p>
          ) : (board === null || board.length === 0) ? <p className="chal-hint">{ar ? 'لوحة الشرف فاضية دلوقتي، ومكانك فوق مستني. العب جولة واحدة وسجّل نتيجتك، وهتلاقي اسمك هنا.' : 'The board is empty, and the top spot is open. Play one round and post your score, and your name is here.'}</p> : (
            <ol className="chal-rows">{board.map((e, i) => <li key={`${e.nick}-${i}`} className={`${i === 0 ? 'is-doctor' : ''}${e.owner ? ' is-owner' : ''}`.trim()}><span>{i + 1}</span><b><span className="lb-framed"><FramedAvatar frame={e.frame || 'gold'} id={e.avatar} photo={photoUrl(e.photo)} size={34} full /></span><span className="lb-nick">{e.nick}</span>{e.owner ? <svg className="owner-badge" viewBox="0 0 24 24" width="18" height="18" role="img" aria-label={ar ? 'مالك الموقع' : 'Site owner'}><path d="M12 2l8 3v6c0 5-3.4 9.3-8 11-4.6-1.7-8-6-8-11V5z" fill="#d4a017" stroke="#8a6508" strokeWidth="1" /><path d="M12 7l1.6 3.4 3.6.4-2.7 2.5.8 3.6L12 15l-3.3 1.9.8-3.6L6.8 10.8l3.6-.4z" fill="#fff6d6" /></svg> : null}</b><em>{e.score}</em></li>)}</ol>
          )}
          {!failed && <p className="chal-hint">{ar ? 'النقط بتتراجع على السيرفر قبل ما تظهر.' : 'Scores are checked on the server before they appear.'}</p>}
        </section>
      )}
    </>
  );
}
