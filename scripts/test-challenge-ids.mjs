// Endpoint-level test for the Challenge round contract: the ids the server hands out must carry no
// tissue, schema or structure name, the served drawing must carry no structure label, and a client that
// echoes an id back must still score. Runs the real handler against a fake database and the real bank
// and plate files from public/api.
import { readFileSync, existsSync } from 'node:fs';
import { handleChallenge } from '../worker/challenge.ts';

const ORIGIN = 'https://example.com';
const assets = {
  fetch: async (req) => {
    const path = 'public' + new URL(req.url).pathname;
    if (!existsSync(path)) return new Response('not found', { status: 404 });
    return new Response(readFileSync(path), { status: 200, headers: { 'content-type': 'application/json' } });
  },
};

function fakeDb() {
  const rounds = new Map();
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => {
      if (/FROM challenge_rounds WHERE id/.test(sql)) return rounds.get(args[0]) ?? null;
      if (/COUNT\(\*\)/.test(sql)) return { n: 0 };
      return null;
    },
    all: async () => ({ results: [], success: true }),
    run: async () => {
      if (/INSERT INTO challenge_rounds/.test(sql)) {
        const [id, created, expires, ip, qids, served, answers] = args;
        rounds.set(id, { id, created, expires, ip, qids, served, answers, score: 0, streak: 0, best: 0, finished: null });
      } else if (/UPDATE challenge_rounds SET answers/.test(sql)) {
        const [answers, served, score, streak, best, id] = args;
        Object.assign(rounds.get(id), { answers, served, score, streak, best });
      } else if (/UPDATE challenge_rounds SET finished/.test(sql)) {
        const [finished, id] = args;
        rounds.get(id).finished = finished;
      }
      return { success: true, meta: { changes: 1 } };
    },
  });
  return { prepare: (sql) => stmt(sql), batch: async () => [], rounds };
}

const env = { DB: fakeDb(), ASSETS: assets };
const call = (path, body) =>
  handleChallenge(new Request(`${ORIGIN}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9' },
    body: JSON.stringify(body ?? {}),
  }), env, new URL(`${ORIGIN}${path}`), Date.now());

let bad = 0;
const check = (name, ok, detail = '') => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

// 1. A round, and the ids it serves.
const res = await call('/api/challenge/round', {});
const round = await res.json();
check('round starts', res.status === 200 && Array.isArray(round.questions) && round.questions.length === 10, `-> ${res.status} n=${round.questions?.length}`);

const ids = round.questions.map((q) => q.id);
check('every served id is an opaque token', ids.every((id) => /^q-[0-9a-f]{24}$/.test(id)), `sample ${ids[0]}`);
const joined = ids.join(' ');
const leaks = ['heart', 'blood', 'smear', 'vena', 'atrium', ':', 'sickle', 'kidney', 'maize', 'testis'];
const hit = leaks.filter((w) => joined.toLowerCase().includes(w));
check('no id spells a slug, structure or separator', hit.length === 0, hit.length ? `leaked: ${hit.join(',')}` : '');

// 2. The served drawing: no structure labels, one neutral name on the figure itself.
const plates = round.questions.filter((q) => q.type === 'plate');
check('round carries plates', plates.length > 0, `n=${plates.length}`);
let svgBad = 0;
let labelOk = 0;
for (const q of plates) {
  const svg = q.plate.svg;
  const labels = svg.match(/aria-label="[^"]*"/g) ?? [];
  if (labels.length !== 1) svgBad++;
  else if (labels[0] !== `aria-label="${q.plate.ar.replace(/["<>]/g, '').trim()}"`) svgBad++;
  else labelOk++;
  if (/<title>|<desc>|data-[a-z0-9-]+=/i.test(svg)) svgBad++;
  // Only the root element's role matters here: the pins inside are buttons, which is correct.
  const rootTag = svg.slice(0, svg.indexOf('>') + 1);
  const rootRoles = rootTag.match(/\srole="[^"]*"/g) ?? [];
  if (rootRoles.length !== 1 || rootRoles[0].trim() !== 'role="img"') svgBad++;
}
check('plate svg: one neutral label, no title/desc/data-*', svgBad === 0, `plates=${plates.length} bad=${svgBad} ok=${labelOk}`);
check('plate.id is the served token, not the slug', plates.every((q) => q.plate.id === q.id), `sample ${plates[0]?.plate?.id}`);

// 3. Echoing the served id back still scores.
const first = round.questions[0];
const answerRes = await call('/api/challenge/answer', { round: round.round, q: first.id, choice: 0 });
const answer = await answerRes.json();
check('answer by served id scores', answerRes.status === 200 && answer.ok === true && typeof answer.correct === 'boolean', `-> ${answerRes.status} ${JSON.stringify(answer).slice(0, 90)}`);

// 4. A bank-style id is refused, which is the whole point of the change.
const legacy = await call('/api/challenge/answer', { round: round.round, q: 'p:human-heart:vena-cavae', choice: 0 });
check('bank id refused', legacy.status === 404 || legacy.status === 409, `-> ${legacy.status}`);

// 5. Finish: results come back under the same served ids, with answers revealed.
const finRes = await call('/api/challenge/finish', { round: round.round });
const fin = await finRes.json();
check('finish returns served ids', finRes.status === 200 && fin.results.every((r) => /^q-[0-9a-f]{24}$/.test(r.id)), `-> ${finRes.status}`);
check('finish reveals answers only after the round', fin.results.every((r) => typeof r.answer === 'number'), '');

// 6. A round stored before this change (plain bank ids) still answers: no in-flight round breaks.
const db = env.DB;
db.rounds.set('r-legacy', { id: 'r-legacy', created: Date.now(), expires: Date.now() + 600000, ip: 'x', qids: JSON.stringify(['s:blood-smear']), served: Date.now(), answers: '[]', score: 0, streak: 0, best: 0, finished: null });
const oldRes = await call('/api/challenge/answer', { round: 'r-legacy', q: 's:blood-smear', choice: 0 });
check('round created before the change still answers', oldRes.status === 200, `-> ${oldRes.status}`);

console.log(bad === 0 ? 'ALL PASS' : `${bad} FAILURES`);
process.exit(bad === 0 ? 0 : 1);
