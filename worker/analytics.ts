import type { D1Database } from './types';
import { authorize } from './admin';
import { cairoDay } from './frames';
import { ensureSourceSchema } from './sources';
import { ensureBeaconSchema } from './beacon';
import { ensureSessionSchema } from './session';
import { birthdayCount, BIRTHDAY_DAY } from './birthday';

// The owner's numbers: how many people came, how many signed in, which door they came through, how long a
// session lasted, and when the last one was. Everything here is read from rows that already exist - the page
// beacon, the sign-in log and the session table - and nothing about a person is stored beyond what those
// tables already hold: a random visitor id, the provider, and the times.
//
// Three of the columns only start counting from ANALYTICS_FROM: the visitor id, the provider on a sign-in and
// the session's last_seen were all added that day. A day before it shows a zero that means "not recorded yet",
// not "nobody came", so the answer carries that date and the panel prints it above the table.
export const ANALYTICS_FROM = '2026-12-30';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

type DayRow = { day: string; visitors: number; signedIn: number; googleWeb: number; googleApp: number; msWeb: number; msApp: number; other: number; sessions: number; avgMin: number | null; lastAt: number | null };
type AccountRow = { player: string; nick: string | null; provider: string | null; door: string | null; sessions: number; lastAt: number | null; lastMin: number | null };

// Cairo wall-clock time for one instant, as HH:MM. The panel prints it inside a bdi, so it stays left-to-right.
function clock(at: number | null): string | null {
  if (!at) return null;
  const d = new Date(at + 2 * 3600_000);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

export async function handleAdminAnalytics(request: Request, db: D1Database, adminKey: string | undefined, now = Date.now()): Promise<Response> {
  const denied = await authorize(request, db, adminKey, now);
  if (denied) return denied;
  if (request.method !== 'GET') return json({ error: 'not_found' }, 404);
  await ensureSourceSchema(db);
  await ensureBeaconSchema(db).catch(() => undefined);
  await ensureSessionSchema(db);

  const DAY = 86400_000;
  const days = 14;
  const since = now - days * DAY;

  // One query per source, all grouped by the same Cairo day, then merged below. Each one is wrapped: a missing
  // table (a fresh database) must leave that column at zero instead of failing the whole panel.
  const [views, signs, sess] = await Promise.all([
    db.prepare("SELECT date(at / 1000, 'unixepoch', '+2 hours') AS day, COUNT(DISTINCT visitor) AS visitors, MAX(at) AS lastAt FROM page_views WHERE at >= ? AND visitor IS NOT NULL GROUP BY day").bind(since).all<{ day: string; visitors: number; lastAt: number | null }>().catch(() => ({ results: [] as { day: string; visitors: number; lastAt: number | null }[] })),
    db.prepare("SELECT date(at / 1000, 'unixepoch', '+2 hours') AS day, COUNT(DISTINCT player) AS signedIn, SUM(CASE WHEN provider = 'google' AND source = 'web' THEN 1 ELSE 0 END) AS googleWeb, SUM(CASE WHEN provider = 'google' AND source = 'android' THEN 1 ELSE 0 END) AS googleApp, SUM(CASE WHEN provider = 'microsoft' AND source = 'web' THEN 1 ELSE 0 END) AS msWeb, SUM(CASE WHEN provider = 'microsoft' AND source = 'android' THEN 1 ELSE 0 END) AS msApp, SUM(CASE WHEN provider IS NULL OR provider NOT IN ('google', 'microsoft') THEN 1 ELSE 0 END) AS other FROM sign_ins WHERE at >= ? GROUP BY day").bind(since).all<{ day: string; signedIn: number; googleWeb: number; googleApp: number; msWeb: number; msApp: number; other: number }>().catch(() => ({ results: [] as { day: string; signedIn: number; googleWeb: number; googleApp: number; msWeb: number; msApp: number; other: number }[] })),
    // A session's length is its last activity minus its start. Sessions that have not been used again carry no
    // last_seen yet, so they are left out of the average rather than counted as zero.
    db.prepare("SELECT date(created / 1000, 'unixepoch', '+2 hours') AS day, COUNT(*) AS sessions, AVG((last_seen - created) / 60000.0) AS avgMin FROM sessions WHERE created >= ? AND last_seen IS NOT NULL AND last_seen > created GROUP BY day").bind(since).all<{ day: string; sessions: number; avgMin: number | null }>().catch(() => ({ results: [] as { day: string; sessions: number; avgMin: number | null }[] })),
  ]);

  const byDay = new Map<string, DayRow>();
  const dayOf = (d: string): DayRow => {
    const kept = byDay.get(d);
    if (kept) return kept;
    const fresh: DayRow = { day: d, visitors: 0, signedIn: 0, googleWeb: 0, googleApp: 0, msWeb: 0, msApp: 0, other: 0, sessions: 0, avgMin: null, lastAt: null };
    byDay.set(d, fresh);
    return fresh;
  };
  for (const r of views.results ?? []) { const d = dayOf(r.day); d.visitors = Number(r.visitors ?? 0); d.lastAt = r.lastAt ? Number(r.lastAt) : d.lastAt; }
  for (const r of signs.results ?? []) { const d = dayOf(r.day); d.signedIn = Number(r.signedIn ?? 0); d.googleWeb = Number(r.googleWeb ?? 0); d.googleApp = Number(r.googleApp ?? 0); d.msWeb = Number(r.msWeb ?? 0); d.msApp = Number(r.msApp ?? 0); d.other = Number(r.other ?? 0); }
  for (const r of sess.results ?? []) { const d = dayOf(r.day); d.sessions = Number(r.sessions ?? 0); d.avgMin = r.avgMin === null || r.avgMin === undefined ? null : Math.round(Number(r.avgMin) * 10) / 10; }

  // Newest day first, and every day of the window is present so a quiet day reads as zero instead of vanishing.
  const today = cairoDay(now);
  const todayAt = Date.parse(`${today}T00:00:00Z`);
  const list: DayRow[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(todayAt - i * DAY).toISOString().slice(0, 10);
    list.push(byDay.get(d) ?? { day: d, visitors: 0, signedIn: 0, googleWeb: 0, googleApp: 0, msWeb: 0, msApp: 0, other: 0, sessions: 0, avgMin: null, lastAt: null });
  }

  // Who signed in, from where, and how long their session ran. The newest activity first, so the top of the
  // list is who is on the site now.
  const accounts = await db.prepare("SELECT s.player AS player, p.nick AS nick, p.provider AS provider, p.source AS door, s.created AS created, s.last_seen AS lastSeen FROM sessions s LEFT JOIN players p ON p.id = s.player ORDER BY COALESCE(s.last_seen, s.created) DESC LIMIT 200").all<{ player: string; nick: string | null; provider: string | null; door: string | null; created: number; lastSeen: number | null }>().catch(() => ({ results: [] as { player: string; nick: string | null; provider: string | null; door: string | null; created: number; lastSeen: number | null }[] }));
  const seen = new Map<string, AccountRow>();
  for (const r of accounts.results ?? []) {
    const kept = seen.get(r.player);
    const last = r.lastSeen ?? r.created;
    if (!kept) {
      seen.set(r.player, { player: r.player, nick: r.nick, provider: r.provider, door: r.door, sessions: 1, lastAt: last, lastMin: r.lastSeen && r.lastSeen > r.created ? Math.round(((r.lastSeen - r.created) / 60000) * 10) / 10 : null });
    } else {
      kept.sessions += 1;
    }
  }
  const people = [...seen.values()].slice(0, 50).map((a) => ({ ...a, lastClock: clock(a.lastAt) }));

  // Each day counts a person once, so adding the days counts somebody once per day they came. That is a
  // count of sign-ins, not of people, and the field is named for what it is so the panel cannot label it as
  // people by accident. The number of distinct accounts over the whole window is a different question and is
  // answered by the people list below, which is one row per account.
  const totals = {
    visitors: list.reduce((n, d) => n + d.visitors, 0),
    signIns: list.reduce((n, d) => n + d.signedIn, 0),
    sessionsMeasured: list.reduce((n, d) => n + d.sessions, 0),
  };

  const birthday = await birthdayCount(db).catch(() => ({ claims: 0, lastAt: null as number | null }));
  return json({
    birthday: { day: BIRTHDAY_DAY, claims: birthday.claims, lastAt: birthday.lastAt },
    from: ANALYTICS_FROM,
    today,
    days: list.map((d) => ({ day: d.day, visitors: d.visitors, signedIn: d.signedIn, googleWeb: d.googleWeb, googleApp: d.googleApp, msWeb: d.msWeb, msApp: d.msApp, other: d.other, sessions: d.sessions, avgSessionMin: d.avgMin, lastVisit: clock(d.lastAt) })),
    people,
    totals,
  });
}
