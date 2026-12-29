// Endpoint-level test for the name screen on the score path: POST /api/score must refuse a reserved or
// obscene display name before it writes anything. Runs the real handler against a stub database.
import { handleLeaderboard } from '../worker/leaderboard.ts';

const PLAYER = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(64);

function stubDb() {
  const stmt = (sql) => ({
    bind: () => stmt(sql),
    first: async () => {
      if (/FROM sessions WHERE token/.test(sql)) return { player: PLAYER, expires: Date.now() + 86400000 };
      if (/FROM players WHERE id/.test(sql)) return { id: PLAYER, owner: 0 };
      return null;
    },
    all: async () => ({ results: [], success: true }),
    run: async () => ({ success: true, meta: { changes: 1 } }),
  });
  return { prepare: (sql) => stmt(sql), batch: async () => [] };
}

const db = stubDb();
const post = (nick) => {
  const request = new Request('https://example.com/api/score', {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `mj_session=${TOKEN}`, 'cf-connecting-ip': '203.0.113.9' },
    body: JSON.stringify({ ticket: '22222222-2222-4222-8222-222222222222', player: PLAYER, nick, score: 10, correct: 1, streak: 1 }),
  });
  return handleLeaderboard(request, db, new URL('https://example.com/api/score'), Date.now());
};

const cases = [
  ['admin', 'nick_impersonation'],
  ['4dm1n', 'nick_impersonation'],
  ['مالك', 'nick_impersonation'],
  ['fuck', 'nick_profanity'],
  ['شرموط', 'nick_profanity'],
];
let bad = 0;
for (const [nick, code] of cases) {
  const res = await post(nick);
  const body = await res.json();
  const ok = res.status === 400 && body.error === code && typeof body.messageAr === 'string';
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${nick} -> ${res.status} ${JSON.stringify(body)}`);
}
// A normal name must get past the screen: it should then fail on the ticket, not on the name.
const res = await post('Ammar77qa');
const body = await res.json();
const ok = body.error === 'bad_ticket';
if (!ok) bad++;
console.log(`${ok ? 'PASS' : 'FAIL'} Ammar77qa -> ${res.status} ${JSON.stringify(body)} (expected bad_ticket: the name itself is allowed)`);
console.log(bad === 0 ? 'ALL PASS' : `${bad} FAILURES`);
process.exit(bad === 0 ? 0 : 1);
