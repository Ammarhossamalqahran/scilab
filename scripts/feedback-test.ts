// Fake-data test for the feedback queue. Run: esbuild scripts/feedback-test.ts --bundle --platform=node --format=esm --external:node:sqlite --outfile=/tmp/fbt.mjs && node --no-warnings /tmp/fbt.mjs
import { DatabaseSync } from 'node:sqlite';
import { handleOpinion, listOpinions, decideOpinion } from '../worker/opinions';
const sql = new DatabaseSync(':memory:');
const wrap = (q: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => wrap(q, a),
  first: async () => (sql.prepare(q).get(...(args as never[])) as never) ?? null,
  all: async () => ({ results: sql.prepare(q).all(...(args as never[])) as never[], success: true }),
  run: async () => { const r = sql.prepare(q).run(...(args as never[])); return { results: [], success: true, meta: { changes: Number(r.changes) } }; },
});
const db = { prepare: (q: string) => wrap(q), batch: async (st: ReturnType<typeof wrap>[]) => { const o = []; for (const s of st) o.push(await s.run()); return o; } } as never;
let ok = 0, bad = 0; const check = (n: string, c: boolean) => { if (c) { ok++; console.log('PASS', n); } else { bad++; console.log('FAIL', n); } };
const post = (b: unknown) => new Request('https://x/api/feedback', { method: 'POST', body: JSON.stringify(b) });
const call = async (b: unknown, t = 1e12) => handleOpinion(post(b), db, new URL('https://x/api/feedback'), t);
const pub = async () => (await (await handleOpinion(new Request('https://x/api/opinions'), db, new URL('https://x/api/opinions'), 1e12)).json() as { opinions: { text: string; nick: string; contact?: string }[] }).opinions;
check('feedback accepted without a name', (await call({ text: 'fake fire feedback', contact: 'fake@example.test' })).status === 200);
check('emoji-only feedback accepted', (await call({ text: '🔥🔥🔥' })).status === 200);
check('empty and over-long rejected', (await call({ text: '   ' })).status === 400 && (await call({ text: 'x'.repeat(1001) })).status === 400);
check('nothing public before approval', (await pub()).length === 0);
const list = await listOpinions(db) as { id: number; kind: string; contact: string | null; nick: string }[];
check('admin list has both, as feedback, nick Student, contact visible to admin only', list.length === 2 && list.every((x) => x.kind === 'feedback' && x.nick === 'Student') && list.some((x) => x.contact === 'fake@example.test'));
const id = list.find((x) => x.contact)!.id;
check('approve works', await decideOpinion(db, id, 'approve'));
const shown = await pub();
check('approved one shows as Student, with no contact in the public output', shown.length === 1 && shown[0].nick === 'Student' && !JSON.stringify(shown).includes('fake@example.test'));
check('reject keeps the other hidden', await decideOpinion(db, list.find((x) => !x.contact)!.id, 'reject') && (await pub()).length === 1);
let last = 0; for (let i = 0; i < 12; i++) last = (await call({ text: 'spam ' + i })).status;
check('rate limit per IP stops spam (429)', last === 429);
console.log(ok + ' passed, ' + bad + ' failed'); process.exit(bad ? 1 : 0);
