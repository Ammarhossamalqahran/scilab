import type { Env } from './types';
import { hiddenSlugs } from './hidden';

// Read-only JSON for the Android app. Everything here is generated at build time by scripts/gen-api.mjs
// from the same data modules the site imports, so a slide or a question can never disagree between the
// web app and the app. Nothing is written here, nothing is user-specific, and the answers are cached hard.
const json = (body: string, status = 200, cache = 'public, max-age=300, s-maxage=3600') =>
  new Response(body, { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache, 'access-control-allow-origin': '*' } });
const error = (what: string, status: number) => new Response(JSON.stringify({ error: what }), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

const MAX_N = 50;
const DEFAULT_N = 10;
const MAX_SCHEMA_PER = 50;
const DEFAULT_SCHEMA_PER = 16;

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
    // The list is filtered by the hidden flag, so it is no longer a static document: a short cache only.
    const hidden = env.DB ? await hiddenSlugs(env.DB, 'specimen') : new Set<string>();
    if (!hidden.size) return json(body, 200, 'public, max-age=60, s-maxage=60');
    const all = JSON.parse(body) as { slug?: string }[];
    return json(JSON.stringify(all.filter((s) => !s.slug || !hidden.has(s.slug))), 200, 'public, max-age=60, s-maxage=60');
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
    // A hidden slide answers exactly what an unknown slug answers, so the page cannot tell them apart.
    if (env.DB && (await hiddenSlugs(env.DB, 'specimen')).has(slug)) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    // The related row and the photo credit ride along on the single slide only; the list stays lean.
    const extraBody = await asset(env, '/api/specimen-extras.json', url.origin);
    if (!extraBody) return error('not_built', 503);
    const extras = JSON.parse(extraBody) as Record<string, { related: string[]; credit: unknown }>;
    const extra = extras[slug];
    if (!extra) return error('not_built', 503);
    return json(JSON.stringify({ ...one, related: extra.related, credit: extra.credit }), 200, 'public, max-age=86400, s-maxage=604800');
  }

  // GET /api/daily: today's specimen, by the page's own rule. The page picks one slide per local calendar day
  // from a pool it builds in the browser; that pool is generated at build time and the day's step is done
  // here, on the Cairo day, so the app and the page cannot disagree.
  if (url.pathname === '/api/daily') {
    const body = await asset(env, '/api/daily-pool.json', url.origin);
    if (!body) return error('not_built', 503);
    let pool: string[] = [];
    try { pool = JSON.parse(body) as string[]; } catch { pool = []; }
    if (!pool.length) return error('not_built', 503);
    const cairo = new Date(Date.now()).toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
    const [y, m, d] = cairo.split('-').map(Number);
    const dayNumber = Math.floor(Date.UTC(y, m - 1, d) / 86400000);
    // 7919 is prime and coprime with the pool size, so every slide appears once before any repeats.
    let index = ((dayNumber * 7919) % pool.length + pool.length) % pool.length;
    // A hidden specimen is never the day's slide: step forward to the next one in the same pool.
    if (env.DB) {
      const hidden = await hiddenSlugs(env.DB, 'specimen');
      for (let i = 0; i < pool.length && hidden.has(pool[index]); i += 1) index = (index + 1) % pool.length;
    }
    return json(JSON.stringify({ date: cairo, id: pool[index], index, pool: pool.length }), 200, 'public, max-age=300, s-maxage=600');
  }

  // GET /api/schemas?section=&page=&per=: the plates the schemas page shows, in the page's own order and
  // numbering. The page slices 16 per page from one array; this slices the same array the same way.
  if (url.pathname === '/api/schemas') {
    const body = await asset(env, '/api/schemas.json', url.origin);
    if (!body) return error('not_built', 503);
    const all = JSON.parse(body) as { total: number; sections: unknown[]; plates: { id: string; section: string }[] };
    const section = (url.searchParams.get('section') ?? '').trim().toLowerCase();
    const hidden = env.DB ? await hiddenSlugs(env.DB, 'plate') : new Set<string>();
    const pool = (section ? all.plates.filter((p) => p.section === section) : all.plates).filter((p) => !hidden.has(p.id));
    const rawPer = Number(url.searchParams.get('per'));
    const per = Number.isFinite(rawPer) && rawPer > 0 ? Math.min(Math.floor(rawPer), MAX_SCHEMA_PER) : DEFAULT_SCHEMA_PER;
    const pages = Math.max(1, Math.ceil(pool.length / per));
    const rawPage = Number(url.searchParams.get('page'));
    const page = Math.min(Math.max(1, Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1), pages);
    return json(JSON.stringify({
      total: all.total, section: section || null, count: pool.length, page, per, pages,
      sections: all.sections, plates: pool.slice((page - 1) * per, page * per),
    }), 200, hidden.size ? 'public, max-age=60, s-maxage=60' : 'public, max-age=86400, s-maxage=604800');
  }

  // GET /api/schemas/{id}: one plate with its drawing as SVG source. The drawing is not a file on the
  // site; it is rendered from the page's own component at build time, so this string is what the page draws.
  if (url.pathname.startsWith('/api/schemas/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/schemas/'.length)).replace(/\/+$/, '');
    if (!id) return error('no_id', 400);
    if (!/^[a-z0-9-]+$/.test(id)) return error('not_found', 404);
    const body = await asset(env, `/api/schemas/${id}.json`, url.origin);
    if (!body) return error('not_found', 404);
    // The site is a single-page app, so a missing file comes back as the app's HTML with a 200. Parsing
    // here is what tells a real plate from that fallback: anything that is not the plate JSON is a 404.
    let plate: unknown;
    try { plate = JSON.parse(body); } catch { return error('not_found', 404); }
    if (env.DB && (await hiddenSlugs(env.DB, 'plate')).has(id)) return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
    return json(JSON.stringify(plate), 200, 'public, max-age=86400, s-maxage=604800');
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
