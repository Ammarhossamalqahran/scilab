import type { Env } from './types';
import { handleLeaderboard, purgeLeaderboard } from './leaderboard';
import { handlePlan } from './plan';
import { handleAppLink } from './sources';
import { handleApp, maintenanceGate } from './app';
import { sessionPlayer } from './session';
import { noteAppVisit } from './sources';
import { handleAchievements } from './achievements';
import { handleBeacon } from './beacon';
import { handleMicrosoft } from './ms';
import { handleAdminGoogle } from './adminAuth';
import { handleAdminAnalytics } from './analytics';
import { handleBirthday } from './birthday';
import { handleTerms } from './terms';
import { handleLab } from './lab';
import { handleAdmin, handleAdminPush, handleAdminWinner, handleAdminCode, handleAdminPhotos, handleAdminPhotoDecision, handleAdminOpinions, handleAdminOpinionDecision, handleAdminVisits, handleAdminSources, handleAdminThreads, handleAdminAudit, handleAdminExamState, handleAdminExamGate } from './admin';
import { handleAsk } from './ask';
import { handleOpinion } from './opinions';
import { handleInbox } from './inbox';
import { handleProfile } from './profile';
import { handleProgress } from './progress';
import { handlePhoto } from './photo';
import { handleGoogle } from './google';
import { handlePush, sendDaily, isLastDayOfMonth } from './push';
import { handleExam } from './exam';
import { handleContent } from './content';
import { handleDailySlide, handleDailyDeck } from './daily';
import { handleThreads } from './threads';
import { handleAdminHidden } from './hidden';
import { handleUni, handleAdminUniversities, sweepUniWarnings } from './uni';
import { handleContact } from './contact';
import { handleChallenge } from './challenge';
import { handleAdminAccounts, handleAdminRole } from './admin';

const MONTHLY_CRON = '0 3 1 * *'; // keep in sync with wrangler.jsonc
const MONTH_END_CRON = '0 18 28-31 * *'; // fires on days 28-31, only the real last day sends
const UNI_WARN_CRON = '0 9 * * *'; // university expiry warning sweep, once a day at 09:00 UTC

// The worker runs for every request (wrangler.jsonc run_worker_first): it sends plain http to https
// first, answers /api/*, and hands everything else to the static assets.
export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    // A plain-http visit used to answer 200 with the whole site over http. Every route is redirected
    // to the same path on https, keeping the query string. 301 so browsers and crawlers remember it.
    if (url.protocol === 'http:') {
      const target = new URL(request.url);
      target.protocol = 'https:';
      return Response.redirect(target.toString(), 301);
    }
    // The Android download is not under /api/, but it must come from the Worker so it can carry the
    // attachment headers and revalidate whenever a new release replaces the file.
    if (url.pathname === '/app/mijharak.apk') return await handleApp(request, env, url);
    // The daily slide deck as one download, for an app that would rather never depend on a window.
    // Served straight from the assets; /api/daily/deck is the same data day by day.
    if (url.pathname === '/api/daily-deck.json') return env.ASSETS.fetch(request);
    // A study exercise on a missing rate limit. It lives outside /api/ and before the assets fallback, because a
    // Worker route after that line never runs. It sends nothing to anyone and it is not linked from the site.
    if (url.pathname === '/lab' || url.pathname === '/lab/sendcode') {
      if (!env.DB) return new Response(JSON.stringify({ ok: true, count: null }), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      return await handleLab(request, env.DB, url);
    }
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    if (!env.DB) return new Response(JSON.stringify({ error: 'no_database' }), { status: 503, headers: { 'content-type': 'application/json' } });
    // Maintenance mode, before any route sees the request. The exemptions live in one function in app.ts.
    const gate = await maintenanceGate(request, env, url).catch(() => null);
    if (gate) return gate;
    // Registration is mandatory: every content route needs a session. The open list is short and deliberate -
    // the doors that let a person sign in, the app's own state and version and code handshake, the panel, the
    // push endpoints a service worker calls without cookies, and the public images (a profile photo and a
    // university logo are drawn on pages and in the app before anybody signs in).
    const mandatorySignIn = !(
      url.pathname.startsWith('/api/google/') || url.pathname.startsWith('/api/ms/') ||
      url.pathname === '/api/app/state' || url.pathname === '/api/app/version' ||
      url.pathname === '/api/app/code' || url.pathname === '/api/app/redeem' ||
      url.pathname.startsWith('/api/admin/') ||
      url.pathname === '/api/push/vapid-key' || url.pathname.startsWith('/api/push/kind') ||
      url.pathname.startsWith('/api/photo/') || url.pathname === '/api/photo' ||
      url.pathname.startsWith('/api/uni/logo/') ||
      // The terms version is public on purpose: the sign-in page has to print the exact version it is asking
      // about before anybody has an account. It is a constant, and it reads nothing.
      url.pathname === '/api/terms' ||
      // The page beacon is the one write a signed-out visitor must be able to make: it is how a visit is
      // counted at all. It stores a path, a duration, a device class and a random id the browser made for
      // itself - nothing about a person - and it reads nothing back. Only POST: nothing else reaches it.
      (url.pathname === '/api/beacon' && request.method === 'POST')
    );
    if (mandatorySignIn) {
      const who = await sessionPlayer(request, env.DB).catch(() => null);
      if (!who) return new Response(JSON.stringify({ error: 'no_session' }), { status: 401, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
      // The app says so on every request; the visit table then counts it as the app, once a day.
      if ((request.headers.get('x-client') ?? '').trim().toLowerCase() === 'android') await noteAppVisit(env.DB, who, Date.now()).catch(() => undefined);
    }
    try {
      if (url.pathname === '/api/admin/google' || url.pathname === '/api/admin/logout' || url.pathname === '/api/admin/check') return await handleAdminGoogle(request, env.DB, url, env.GOOGLE_CLIENT_ID);
      if (url.pathname === '/api/contact' || url.pathname === '/api/admin/messages' || url.pathname === '/api/admin/message') {
        // The admin key rides the same header the rest of the admin surface uses; pass it through.
        (request as Request & { adminKey?: string }).adminKey = env.ADMIN_KEY;
        return await handleContact(request, env.DB, url, Date.now(), env.TURNSTILE_SECRET);
      }
      if (url.pathname === '/api/admin/push' && request.method === 'POST') return await handleAdminPush(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/data' && request.method === 'GET') return await handleAdmin(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/winner' && request.method === 'POST') return await handleAdminWinner(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/photo' || url.pathname.startsWith('/api/photo/')) return await handlePhoto(request, env.DB, url);
      if (url.pathname === '/api/admin/photos' && request.method === 'GET') return await handleAdminPhotos(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/photo' && request.method === 'POST') return await handleAdminPhotoDecision(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/opinions' && request.method === 'GET') return await handleAdminOpinions(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/opinion' && request.method === 'POST') return await handleAdminOpinionDecision(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/accounts' && request.method === 'GET') return await handleAdminAccounts(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/visits' && request.method === 'GET') return await handleAdminVisits(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/sources' && request.method === 'GET') return await handleAdminSources(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/analytics' && request.method === 'GET') return await handleAdminAnalytics(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/role' && request.method === 'POST') return await handleAdminRole(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/opinions' || url.pathname.startsWith('/api/opinion/') || url.pathname === '/api/opinion' || url.pathname === '/api/feedback') return await handleOpinion(request, env.DB, url, Date.now(), env.TURNSTILE_SECRET);
      // Read-only content for the Android app. Exact paths only: /api/exam/ (with a slash) stays the exam system.
      // The daily slide deck for the app: /api/daily itself is unchanged, these sit beside it.
      if (url.pathname === '/api/daily/slide') return await handleDailySlide(request, env, url);
      if (url.pathname === '/api/daily/deck') return await handleDailyDeck(request, env, url);
      if (url.pathname === '/api/specimens' || url.pathname.startsWith('/api/specimens/') || url.pathname === '/api/sections' || url.pathname === '/api/schemas' || url.pathname.startsWith('/api/schemas/') || url.pathname === '/api/daily' || url.pathname === '/api/exam') return await handleContent(request, env, url);
      if (url.pathname.startsWith('/api/exam/')) return await handleExam(request, env.DB, url, Date.now(), env.EXAM_GATE);
      if (url.pathname.startsWith('/api/google/')) return await handleGoogle(request, env.DB, url, env.GOOGLE_CLIENT_ID);
      if (url.pathname === '/api/profile') return await handleProfile(request, env.DB);
      // Badges and titles: read what this player has, wear one title that is open to him.
      if (url.pathname.startsWith('/api/me/')) return await handleAchievements(request, env.DB, url);
      if (url.pathname === '/api/thread/mine') return await handleThreads(request, env.DB, url);
      // The university plan: a scoped panel for one university, and the owner's side of it.
      if (url.pathname.startsWith('/api/uni/')) return await handleUni(request, env.DB, url);
      if (url.pathname === '/api/admin/universities' || url.pathname === '/api/admin/university' || url.pathname === '/api/admin/university/code') return await handleAdminUniversities(request, env.DB, url, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/threads' || url.pathname.startsWith('/api/admin/thread/')) return await handleAdminThreads(request, env.DB, url, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/audit') return await handleAdminAudit(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/exam-state') return await handleAdminExamState(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/exam-gate') return await handleAdminExamGate(request, env.DB, env.ADMIN_KEY);
      if (url.pathname === '/api/admin/hidden' || url.pathname === '/api/admin/hide') return await handleAdminHidden(request, env, url, env.ADMIN_KEY);
      if (url.pathname.startsWith('/api/ms/')) return await handleMicrosoft(request, env.DB, url, { id: env.MS_CLIENT_ID, secret: env.MS_CLIENT_SECRET, tenant: env.MS_TENANT, redirect: env.MS_REDIRECT });
      if (url.pathname === '/api/birthday' || url.pathname === '/api/birthday/claim') return await handleBirthday(request, env.DB, url);
      if (url.pathname === '/api/terms' || url.pathname === '/api/terms/consent') return await handleTerms(request, env.DB, url);
      if (url.pathname === '/api/beacon') return await handleBeacon(request, env.DB);
      if (url.pathname === '/api/progress') return await handleProgress(request, env.DB, url);
      if (url.pathname === '/api/plan') return await handlePlan(request, env, url, url.origin);
      if (url.pathname === '/api/app/code' || url.pathname === '/api/app/redeem') return await handleAppLink(request, env.DB, url);
      // The app's own photo, reached with the session token instead of a cookie. Same handler as /api/photo/mine.
      if (url.pathname === '/api/app/photo/mine') return await handlePhoto(request, env.DB, url);
      if (url.pathname === '/api/app/version') return await handleApp(request, env, url);
      if (url.pathname === '/api/app/state') return await handleApp(request, env, url);
      if (url.pathname === '/api/admin/maintenance') return await handleApp(request, env, url);
      // The Challenge game. New routes only, so no existing page or endpoint changes shape.
      if (url.pathname.startsWith('/api/challenge/')) return await handleChallenge(request, env, url);
      if (url.pathname.startsWith('/api/inbox')) return await handleInbox(request, env.DB, url);
      if (url.pathname === '/api/ask') return await handleAsk(request, env);
      if (url.pathname.startsWith('/api/push/')) return await handlePush(request, env.DB, url);
      return await handleLeaderboard(request, env.DB, url);
    } catch (e) {
      console.error('api_error', url.pathname, request.method, e instanceof Error ? `${e.name}: ${e.message}` : 'unknown'); // path and error text only, no request body, so Worker logs show why a 500 happened
      return new Response(JSON.stringify({ error: 'server_error' }), { status: 500, headers: { 'content-type': 'application/json' } });
    }
  },
  // Daily reminder (cron in wrangler.jsonc).
  async scheduled(event: { cron?: string }, env: Env): Promise<void> {
    if (!env.DB) return;
    if (event.cron === UNI_WARN_CRON) await sweepUniWarnings(env.DB, env);
    else if (event.cron === MONTHLY_CRON) await purgeLeaderboard(env.DB);
    else if (event.cron === MONTH_END_CRON) { if (isLastDayOfMonth()) await sendDaily(env.DB, fetch, 'monthly'); }
    else await sendDaily(env.DB);
  },
};
