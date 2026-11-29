// Fake-data test: pending count on /api/admin/check. Run: esbuild scripts/admin-badge-test.ts --bundle --platform=node --format=esm --external:node:sqlite --outfile=/tmp/ab.mjs && node --no-warnings /tmp/ab.mjs
import { DatabaseSync } from 'node:sqlite';
import { handleAdminGoogle, ensureSessionSchema, SESSION_PREFIX } from '../worker/adminAuth';
const sql = new DatabaseSync(':memory:');
const wrap = (q: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => wrap(q, a),
  first: async () => (sql.prepare(q).get(...(args as never[])) as never) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...(args as never[])) as never[], success: true }),
  run: async () => { const r = sql.prepare(q).run(...(args as never[])); return { results: [], success: true, meta: { changes: Number(r.changes) } }; },
});
const db = { prepare: (q: string) => wrap(q), batch: async (l: any[]) => { for (const s of l) await s.run(); return []; } } as never;
let bad = 0; const check = (n: string, c: boolean) => { console.log(c ? 'PASS' : 'FAIL', n); if (!c) bad++; };
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const token = SESSION_PREFIX + 'a'.repeat(64);
await ensureSessionSchema(db);
const h = hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
sql.prepare('INSERT INTO admin_sessions (h, exp) VALUES (?, ?)').run(h, Date.now() + 100000);
sql.exec("CREATE TABLE photos (player_id TEXT, pub TEXT, status TEXT); INSERT INTO photos VALUES ('p1','x','pending'),('p2','y','approved'),('p3','z','pending');");
sql.exec("CREATE TABLE opinions (id INTEGER, status TEXT); INSERT INTO opinions VALUES (1,'pending'),(2,'rejected');");
const call = async (session: string) => (await handleAdminGoogle(new Request('https://x/api/admin/check', { method: 'POST', body: JSON.stringify({ session }) }), db, new URL('https://x/api/admin/check'), 'cid')).json() as Promise<any>;
let r = await call(token);
check('owner session: pending = 2 photos + 1 opinion', r.ok === true && r.pending === 3);
r = await call(SESSION_PREFIX + 'b'.repeat(64));
check('bad session: ok false, no pending field', r.ok === false && !('pending' in r));
sql.exec('DROP TABLE opinions');
r = await call(token);
check('missing table does not break the check', r.ok === true && r.pending === 0);
if (bad) process.exit(1);
