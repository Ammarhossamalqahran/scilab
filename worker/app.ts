import type { Env } from './types';

// The Android app, served from one stable URL forever. The file at /app/mijharak.apk is replaced on every
// release, and everything the page and the app read about it comes from one generated record,
// /app/version.json, whose size and sha256 are computed from that exact file at build time. So the version
// the page prints, the version /api/app/version returns and the bytes at the download URL cannot disagree.
const APK_PATH = '/app/mijharak.apk';
const VERSION_PATH = '/app/version.json';

type Release = {
  versionCode: number; versionName: string; publishedAt: string; notesAr: string;
  url: string; published: boolean; sha256: string | null; size: number | null;
};

const json = (body: unknown, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': cache } });

async function asset(env: Env, path: string, origin: string): Promise<Response | null> {
  try {
    const res = await env.ASSETS.fetch(new Request(new URL(path, origin).toString()));
    return res.ok ? res : null;
  } catch { return null; }
}

async function release(env: Env, origin: string): Promise<Release | null> {
  const res = await asset(env, VERSION_PATH, origin);
  if (!res) return null;
  try { return JSON.parse(await res.text()) as Release; } catch { return null; }
}

export async function handleApp(request: Request, env: Env, url: URL): Promise<Response> {
  // GET /api/app/version: what the app checks on open, and what the download page prints.
  if (url.pathname === '/api/app/version') {
    const v = await release(env, url.origin);
    if (!v) return json({ error: 'not_built' }, 503);
    return json({ ...v, url: new URL(APK_PATH, url.origin).toString() }, 200, 'public, max-age=60, s-maxage=300');
  }

  // GET /app/mijharak.apk: the download itself, at a URL that never changes.
  if (url.pathname === APK_PATH) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return json({ error: 'method_not_allowed' }, 405);
    const v = await release(env, url.origin);
    if (!v) return json({ error: 'not_published' }, 503);
    if (!v.published) return json({ error: 'not_published' }, 503);
    const file = await asset(env, APK_PATH, url.origin);
    if (!file) return json({ error: 'not_published' }, 503);
    const headers = new Headers();
    // A browser must download this, not try to render it, and the name it saves carries the version.
    headers.set('content-type', 'application/vnd.android.package-archive');
    headers.set('content-disposition', `attachment; filename="mijharak-${v.versionName}.apk"`);
    if (v.size) headers.set('content-length', String(v.size));
    if (v.sha256) {
      headers.set('etag', `"${v.sha256}"`);
      headers.set('x-apk-sha256', v.sha256);
    }
    // A release replaces the file at this path, so it must revalidate rather than sit in a cache for a week.
    headers.set('cache-control', 'public, max-age=0, must-revalidate');
    return new Response(request.method === 'HEAD' ? null : file.body, { status: 200, headers });
  }

  return json({ error: 'not_found' }, 404);
}
