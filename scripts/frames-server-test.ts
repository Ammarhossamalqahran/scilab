// Fake-data test for server-checked frames (phase 1). Run: esbuild scripts/frames-server-test.ts --bundle --platform=node --format=esm --outfile=/tmp/fst.mjs && node /tmp/fst.mjs
import { DatabaseSync } from 'node:sqlite';
import { handleLeaderboard, ensureSchema } from '../worker/leaderboard';
import { handleProfile } from '../worker/profile';
import { awardFrames } from '../worker/frames';

const sql = new DatabaseSync(':memory:');
const wrap = (q: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => wrap(q, a),
  first: async () => (sql.prepare(q).get(...(args as never[])) as never) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...(args as never[])) as never[], success: true }),
  run: async () => { const r = sql.prepare(q).run(...(args as never[])); return { results: [], success: true, meta: { changes: Number(r.changes) } }; },
});
const db = { prepare: (q: string) => wrap(q), batch: async (st: ReturnType<typeof wrap>[]) => { const out = []; for (const s of st) out.push(await s.run()); return out; } } as never;
let ok = 0, bad = 0;
const check = (name: string, cond: boolean) => { if (cond) { ok++; console.log('PASS', name); } else { bad++; console.log('FAIL', name); } };
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const post = (path: string, body: unknown) => new Request(`https://x${path}`, { method: 'POST', body: JSON.stringify(body) });
const T0 = 1_800_000_000_000;

await ensureSchema(db);
const [P1, P2, OWN, P4] = [uuid(1), uuid(2), uuid(3), uuid(4)];
// existing player with an old score, inserted before the frame tables exist (tests the one-off backfill)
sql.prepare('INSERT INTO players (id, nick, nick_lc, created) VALUES (?,?,?,?)').run(P4, 'old_player', 'old_player', T0);
sql.prepare('INSERT INTO scores (player_id, score, correct, streak, at, mode) VALUES (?,?,?,?,?,?)').run(P4, 160, 20, 10, T0 + 5, 'survival');
for (const [id, nick, owner] of [[P1, 'fake_one', null], [P2, 'fake_two', null], [OWN, 'fake_owner', 1]] as const)
  sql.prepare('INSERT INTO players (id, nick, nick_lc, created, owner) VALUES (?,?,?,?,?)').run(id, nick, nick, T0, owner);
const wear = async (p: string, frame: string) => (await handleProfile(post('/api/profile', { player: p, frame }), db, T0 + Math.random() * 1e6)).status;
const earned = async (p: string) => (await (await handleLeaderboard(new Request(`https://x/api/me/frames?player=${p}`), db, new URL(`https://x/api/me/frames?player=${p}`), T0)).json() as { earned: string[] }).earned;

check('new player cannot wear score100', (await wear(P1, 'score100')) === 403);
check('new player cannot wear doctor / survivor / allround', (await wear(P1, 'doctor')) === 403 && (await wear(P1, 'survivor')) === 403 && (await wear(P1, 'allround')) === 403);
check('new player can wear gold', (await wear(P1, 'gold')) === 200);
check('rank1 frames stay owner-only', (await wear(P1, 'rank1-month')) === 403);
check('unknown frame id rejected', (await wear(P1, 'nope')) === 400);
check('streak frames are now server-checked too', (await wear(P1, 'streak7')) === 403);

await awardFrames(db, P1, 'sprint60', 55, T0);
check('score 55 earns score50 only', JSON.stringify((await earned(P1)).sort()) === '["score50"]');
check('now can wear score50', (await wear(P1, 'score50')) === 200);
check('still cannot wear score100', (await wear(P1, 'score100')) === 403);
await awardFrames(db, P1, 'sprint60', 121, T0 + 1);
check('score 121 earns score100 and doctor', (await earned(P1)).includes('score100') && (await earned(P1)).includes('doctor'));
await awardFrames(db, P1, 'tf', 70, T0 + 2); await awardFrames(db, P1, 'dept', 99, T0 + 3);
check('tf 70 earns tface, dept 99 earns nothing', (await earned(P1)).includes('tface') && !(await earned(P1)).includes('deptmaster'));
check('allround needs all four modes (3 so far)', !(await earned(P1)).includes('allround'));
await awardFrames(db, P1, 'survival', 10, T0 + 4);
check('allround after the fourth mode', (await earned(P1)).includes('allround'));
check('a different player is not affected', (await earned(P2)).length === 0 && (await wear(P2, 'tface')) === 403);
check('owner wears every frame (14 ids)', (await Promise.all(['gold','streak7','streak30','score50','score100','doctor','streak14','streak60','tface','deptmaster','survivor','allround','rank1-month','rank1-x3'].map((f) => wear(OWN, f)))).every((s) => s === 200));

// challenge frames: earned only inside their own challenge
{
  const Q = uuid(9); sql.prepare('INSERT INTO players (id, nick, nick_lc, created) VALUES (?,?,?,?)').run(Q, 'fake_q', 'fake_q', T0);
  check('new player cannot wear a challenge frame', (await wear(Q, 'sp60-1')) === 403 && (await wear(Q, 'surv-3')) === 403);
  await awardFrames(db, Q, 'sprint60', 170, T0 + 20);
  let e = await earned(Q);
  check('sprint60 170 earns sp60-1 (and old frames) only, no other challenge frame', e.includes('sp60-1') && !e.includes('sp60-2') && !e.some((f) => /^(tf|dept|surv)-/.test(f)));
  await awardFrames(db, Q, 'tf', 180, T0 + 21);
  e = await earned(Q);
  check('tf 180 earns tf-1 and tf-2 but not tf-3', e.includes('tf-1') && e.includes('tf-2') && !e.includes('tf-3'));
  await awardFrames(db, Q, 'dept', 310, T0 + 22);
  check('a sprint60 score never gives a tf/dept/survival frame, dept 310 gives dept-1..3', (await earned(Q)).filter((f) => f.startsWith('dept-')).length === 3 && !(await earned(Q)).includes('surv-1'));
  await awardFrames(db, Q, 'survival', 500, T0 + 23);
  check('survival 500 earns surv-1..3', (await earned(Q)).filter((f) => f.startsWith('surv-')).length === 3);
  check('earned challenge frame can be worn, an unearned one cannot', (await wear(Q, 'tf-2')) === 200 && (await wear(Q, 'tf-3')) === 403 && (await wear(Q, 'sp60-3')) === 403);
  const R = uuid(10); sql.prepare('INSERT INTO players (id, nick, nick_lc, created) VALUES (?,?,?,?)').run(R, 'fake_r', 'fake_r', T0);
  await awardFrames(db, R, 'tf', 299, T0 + 24); await awardFrames(db, R, 'sprint60', 100, T0 + 25);
  check('tf 299 earns all three tf frames, sprint60 100 earns no challenge frame', (await earned(R)).filter((f) => /^tf-/.test(f)).length === 3 && !(await earned(R)).includes('sp60-1'));
}
// fake equipped frame on the leaderboard shows as gold; earned one stays
sql.prepare("UPDATE players SET frame='survivor' WHERE id=?").run(P2);
sql.prepare("UPDATE players SET frame='doctor' WHERE id=?").run(P1);
sql.prepare("UPDATE players SET frame='doctor' WHERE id=?").run(OWN);
for (const [p, s] of [[P1, 130], [P2, 40], [OWN, 90]] as const) sql.prepare('INSERT INTO scores (player_id, score, correct, streak, at, mode) VALUES (?,?,?,?,?,?)').run(p, s, 5, 5, T0 + 10, 'sprint60');
const lbUrl = new URL('https://x/api/leaderboard?period=all&mode=sprint60');
const lb = await (await handleLeaderboard(new Request(lbUrl), db, lbUrl, T0 + 20)).json() as { entries: { nick: string; frame: string }[] };
const fr = Object.fromEntries(lb.entries.map((e) => [e.nick, e.frame]));
check('leaderboard hides an unearned frame (fake_two shows gold)', fr.fake_two === 'gold');
check('leaderboard keeps an earned frame (fake_one doctor)', fr.fake_one === 'doctor');
check('leaderboard keeps the owner frame', fr.fake_owner === 'doctor');
check('leaderboard output has no internal player id', lb.entries.every((e) => !('id' in e)));

check('backfill: a player who had survival 160 before the release has survivor and cannot wear tface', (await earned(P4)).join() === 'survivor' && (await wear(P4, 'tface')) === 403 && (await wear(P4, 'survivor')) === 200);

// ---- phase 2: visit days ----
const { streakOf, cairoDay } = await import('../worker/frames');
const V = uuid(7); sql.prepare('INSERT INTO players (id, nick, nick_lc, created) VALUES (?,?,?,?)').run(V, 'visitor', 'visitor', T0);
const visit = async (p: string, at: number) => (await (await handleLeaderboard(post('/api/visit', { player: p }), db, new URL('https://x/api/visit'), at)).json()) as { streak: number; best: number; earned: string[] };
const D = 86400_000; const noon = T0 - (T0 % D) + 10 * 3600_000; // fixed daytime
let r = await visit(V, noon);
check('first visit: streak 1, no streak frame', r.streak === 1 && !r.earned.includes('streak7'));
r = await visit(V, noon + 3600_000);
check('same day twice counts once', r.streak === 1);
for (let i = 1; i <= 6; i++) r = await visit(V, noon + i * D);
check('7 days in a row earns streak7 (server clock)', r.streak === 7 && r.earned.includes('streak7') && !r.earned.includes('streak14'));
check('player can now wear streak7 but not streak14', (await wear(V, 'streak7')) === 200 && (await wear(V, 'streak14')) === 403);
check('a visit after a 3-day gap resets the current streak but keeps best', (await visit(V, noon + 10 * D)).streak === 1 && (await visit(V, noon + 10 * D)).best === 7);
check('a new player cannot wear streak60 anymore (phase 1 allowed it)', (await wear(P2, 'streak60')) === 403 && (await wear(P2, 'streak7')) === 403);
check('client cannot send a day: body day/date is ignored', (await (await handleLeaderboard(post('/api/visit', { player: uuid(9), day: '2020-01-01' }), db, new URL('https://x/api/visit'), noon)).json() as { streak: number }).streak === 1);
check('streakOf unit: run ending yesterday still counts', streakOf(['2026-03-01', '2026-03-02', '2026-03-03'], '2026-03-04').streak === 3 && streakOf(['2026-03-01'], '2026-03-04').streak === 0);
check('cairoDay uses Cairo time (22:30 UTC is next day in Cairo)', cairoDay(Date.parse('2026-03-01T22:30:00Z')) === '2026-03-02');
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
