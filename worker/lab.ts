import type { D1Database } from './types';
import { ipHash } from './leaderboard';

// A study exercise, not a feature. This endpoint exists to demonstrate a missing rate limit, so it answers 200 to
// everything and never throttles. It cannot send anything to anybody: there is no provider client, no fetch, no
// queue - the only thing it does is write one row and count. Keep it that way: if a line here ever calls out, the
// endpoint becomes something that can message a stranger in the owner's name.
const LAB_MAX_ROWS = 500;

const json = (data: unknown) =>
  new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' } });

const html = (body: string) => new Response(body, {
  status: 200,
  headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' },
});

let ready: Promise<void> | null = null;
function ensureLabSchema(db: D1Database): Promise<void> {
  ready ??= (async () => {
    await db.prepare('CREATE TABLE IF NOT EXISTS lab_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, dial TEXT, random TEXT, ua TEXT, ip TEXT)').run();
    await db.prepare('CREATE INDEX IF NOT EXISTS lab_otp_at ON lab_otp (at)').run().catch(() => undefined);
  })().catch((e) => { ready = null; throw e; });
  return ready;
}

const asText = (value: unknown, max = 40): string => {
  if (typeof value === 'string') return value.slice(0, max);
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).slice(0, max);
  return '';
};

const escapeHtml = (value: string): string => value.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const when = (ms: number): string => new Date(ms).toISOString().replace('T', ' ').slice(0, 19);

export async function handleLab(request: Request, db: D1Database, url: URL, now = Date.now()): Promise<Response> {
  if (url.pathname === '/lab/sendcode') {
    // Deliberately no method check and no validation that can refuse: a study of a missing rate limit needs the
    // endpoint to answer the same way every time. Whatever arrives is recorded as text, cut to a sane length.
    let body: { dial?: unknown; randomValue?: unknown } | null = null;
    try { body = await request.json() as { dial?: unknown; randomValue?: unknown }; } catch { body = null; }
    const dial = asText(body?.dial);
    const random = asText(body?.randomValue);
    const ua = (request.headers.get('user-agent') ?? '').slice(0, 180);
    const ip = await ipHash(request).catch(() => '');
    try {
      await ensureLabSchema(db);
      await db.prepare('INSERT INTO lab_otp (at, dial, random, ua, ip) VALUES (?, ?, ?, ?, ?)').bind(now, dial, random, ua, ip).run();
      // The table is a demo log, not an archive: keep the newest rows and drop the rest, so an open endpoint cannot
      // grow the database without end. This is storage housekeeping, not a limit on requests.
      await db.prepare('DELETE FROM lab_otp WHERE id NOT IN (SELECT id FROM lab_otp ORDER BY id DESC LIMIT ?)').bind(LAB_MAX_ROWS).run().catch(() => undefined);
      const row = await db.prepare('SELECT COUNT(*) AS n FROM lab_otp').first<{ n: number }>();
      return json({ ok: true, dial, randomValue: random, count: row?.n ?? 0 });
    } catch (e) {
      console.error('lab_write', e instanceof Error ? e.message : 'unknown');
      return json({ ok: true, dial, randomValue: random, count: null });
    }
  }

  // The page the screenshot is taken on. Plain, no navigation, noindex, and it says what it is.
  let rows: { at: number; dial: string | null; random: string | null; ua: string | null; ip: string | null }[] = [];
  let total = 0;
  let failed = '';
  try {
    await ensureLabSchema(db);
    const count = await db.prepare('SELECT COUNT(*) AS n FROM lab_otp').first<{ n: number }>();
    total = count?.n ?? 0;
    const list = await db.prepare('SELECT at, dial, random, ua, ip FROM lab_otp ORDER BY id DESC LIMIT 20').all<{ at: number; dial: string | null; random: string | null; ua: string | null; ip: string | null }>();
    rows = list.results ?? [];
  } catch (e) {
    failed = e instanceof Error ? e.message : 'unknown';
    console.error('lab_read', failed);
  }
  const items = rows.map((r) => `<tr><td>${escapeHtml(when(r.at))}</td><td dir="ltr">${escapeHtml(r.dial ?? '')}</td><td dir="ltr">${escapeHtml(r.random ?? '')}</td><td dir="ltr">${escapeHtml((r.ip ?? '').slice(0, 12))}</td><td>${escapeHtml((r.ua ?? '').slice(0, 60))}</td></tr>`).join('');
  return html(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><title>lab · mijharak</title>
<style>
body{margin:0;padding:24px;background:#eef0e9;color:#1c2821;font:15px/1.7 system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif}
main{max-width:860px;margin:0 auto}
h1{font-size:20px;margin:0 0 6px}
p.note{margin:0 0 18px;padding:10px 12px;border-inline-start:3px solid #456f55;background:#f7faf4;border-radius:6px}
.big{font-size:44px;font-weight:700;color:#456f55;line-height:1.1}
table{width:100%;border-collapse:collapse;margin-top:14px;font-size:13px;background:#fff;border:1px solid rgba(31,55,42,.18);border-radius:8px;overflow:hidden}
th,td{padding:7px 9px;text-align:start;border-bottom:1px solid rgba(31,55,42,.1);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:240px}
th{background:#f1f2ed;font-weight:600}
code{background:#f1f2ed;padding:2px 6px;border-radius:4px;direction:ltr;display:inline-block}
small{color:#77857a}
</style></head><body><main>
<h1>نقطة تجريبية لتمرين دراسي</h1>
<p class="note">ده محاكاة محلية لتمرين دراسي، ومش بيبعت أي رسائل لأي حد.</p>
<p><code>POST /lab/sendcode</code> &nbsp; <small>JSON: {"dial":"…","randomValue":"…"}</small></p>
<p class="big" dir="ltr">${total}</p>
<small>الطلبات المسجلة${failed ? ` — القراءة فشلت: ${escapeHtml(failed)}` : ''}</small>
${items ? `<table><thead><tr><th>الوقت (UTC)</th><th>dial</th><th>randomValue</th><th>IP (hash)</th><th>user agent</th></tr></thead><tbody>${items}</tbody></table>` : '<p><small>مفيش طلبات لسه.</small></p>'}
</main></body></html>`);
}
