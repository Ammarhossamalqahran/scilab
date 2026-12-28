import type { Env } from './types';

// Read-only JSON for the Android app. Everything here is generated at build time by scripts/gen-api.mjs
// from the same data modules the site imports, so a slide or a question can never disagree between the
// web app and the app. Nothing is written here, nothing is user-specific, and the answers are cached hard.
const json = (body: string, status = 200, cache = 'public, max-age=300, s-maxage=3600') =>
  new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'access-control-allow-origin': '*' } });
const error = (what: string, status: number) => new Response(JSON.stringify({ error: what }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const MAX_N = 50;
const DEFAULT_N = 10;

async function asset(env: Env, path: string, origin: string): Promise<string | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, origin).toString()));
    if (!res.ok) return null;
    return await res.text();
  } catch { return null; }
}

export async function handleContent(request: Request, env: Env, url: URL): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') return error('method_not_allowed', 405);

  // GET /api/specimens: every slide, as one array. Static, so it is cached for a day at the edge.
  if (url.pathname === '/api/specimens') {
    const body = await asset(env, '/api/specimens.json', url.origin);
    if (!body) return error('not_built', 503);
    return json(body, 200, 'public, max-age=86400, s-maxage=604800');
  }

  // GET /api/specimens/{slug}: one slide, 404 for a slug that is not in the data.
  if (url.pathname.startsWith('/api/specimens/')) {
    const slug = decodeURIComponent(url.pathname.slice('/api/specimens/'.length)).replace(/\/+$/, '');
    if (!slug) return error('no_slug', 400);
    const body = await asset(env, '/api/specimens.json', url.origin);
    if (!body) return error('not_built', 503);
    const all = JSON.parse(body) as { slug: string }[];
    const one = all.find((s) => s.slug === slug);
    if (!one) return error('not_found', 404);
    // The related row and the photo credit ride along on the single slide only; the list stays lean.
    const extraBody = await asset(env, '/api/specimen-extras.json', url.origin);
    if (!extraBody) return error('not_built', 503);
    const extras = JSON.parse(extraBody) as Record<string, { related: string[]; credit: unknown }>;
    const extra = extras[slug];
    if (!extra) return error('not_built', 503);
    return json(JSON.stringify({ ...one, related: extra.related, credit: extra.credit }), 200, 'public, max-age=86400, s-maxage=604800');
  }

  // GET /api/sections: the eight departments, named the way the site names them, with a slide count each.
  if (url.pathname === '/api/sections') {
    const body = await asset(env, '/api/sections.json', url.origin);
    if (!body) return error('not_built', 503);
    return json(body, 200, 'public, max-age=86400, s-maxage=604800');
  }

  // GET /api/exam?section=&n=&lang=: a paper's worth of questions with the answer key. The bank is the
  // same one the site's own quiz builder uses; the app gets the right index and shuffles as it likes.
  if (url.pathname === '/api/exam') {
    const lang = url.searchParams.get('lang') === 'ar' ? 'ar' : 'en';
    const section = (url.searchParams.get('section') ?? '').trim().toLowerCase();
    const raw = Number(url.searchParams.get('n'));
    const n = Number.isFinite(raw) && raw > 0 ? Math.min(Math.floor(raw), MAX_N) : DEFAULT_N;
    const body = await asset(env, `/api/questions-${lang}.json`, url.origin);
    if (!body) return error('not_built', 503);
    const bank = JSON.parse(body) as { id: string; section: string; prompt: string; options: string[]; right: number }[];
    const pool = section ? bank.filter((q) => q.section === section) : bank;
    if (pool.length === 0) return json(JSON.stringify({ lang, section: section || null, count: 0, available: 0, questions: [] }), 200, 'no-store');
    // Fresh order per request, so two students do not get the same paper in the same sequence.
    const picked: typeof pool = [];
    const taken = new Set<number>();
    while (picked.length < Math.min(n, pool.length)) {
      const i = Math.floor(Math.random() * pool.length);
      if (taken.has(i)) continue;
      taken.add(i);
      picked.push(pool[i]);
    }
    return json(JSON.stringify({ lang, section: section || null, count: picked.length, available: pool.length, questions: picked }), 200, 'no-store');
  }

  return error('not_found', 404);
}
