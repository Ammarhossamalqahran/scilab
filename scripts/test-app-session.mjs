// Endpoint-level test for the app's credential path: a native HTTP client keeps no cookie jar, so the
// session token it holds (from POST /api/app/redeem, or the x-session-token header on a sign-in response)
// must open the same session-guarded routes. Runs the real handlers against a stub database.
import { handlePhoto } from '../worker/photo.ts';
import worker from '../worker/index.ts';
import { handleProfile } from '../worker/profile.ts';

const PLAYER = '11111111-1111-4111-8111-111111111111';
const OTHER = '33333333-3333-4333-8333-333333333333';
const TOKEN = 'a'.repeat(64);
const JPEG = 'data:image/jpeg;base64,' + 'A'.repeat(400);

function stubDb() {
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    first: async () => {
      if (/FROM sessions WHERE token/.test(sql)) return args[0] === TOKEN ? { player: PLAYER, expires: Date.now() + 86400000 } : null;
      if (/FROM photos WHERE player_id/.test(sql)) return { data: 'A'.repeat(400), status: 'approved' };
      if (/FROM players WHERE id/.test(sql)) return { id: PLAYER, nick: 'Ammar', owner: 0 };
      if (/sqlite_master/.test(sql)) return { n: 1 };
      return null;
    },
    all: async () => ({ results: [], success: true }),
    run: async () => ({ success: true, meta: { changes: 1 } }),
  });
  return { prepare: (sql) => stmt(sql), batch: async () => [] };
}

const db = stubDb();
const photo = (headers, path = '/api/app/photo/mine') =>
  handlePhoto(new Request(`https://example.com${path}`, { method: 'GET', headers }), db, new URL(`https://example.com${path}`), Date.now());
const profile = (headers, body) =>
  handleProfile(new Request('https://example.com/api/profile', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '203.0.113.9', ...headers },
    body: JSON.stringify(body),
  }), db, Date.now());

let bad = 0;
const check = (name, ok, detail) => { if (!ok) bad++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name} ${detail}`); };

// 1. The app's token, as a plain header, opens the photo route with no cookie at all.
{
  const res = await photo({ 'x-session-token': TOKEN });
  const body = await res.json();
  check('x-session-token -> own photo', res.status === 200 && body.status === 'approved' && body.image === JPEG, `-> ${res.status} ${JSON.stringify(body).slice(0, 80)}`);
}
// 2. The same token as a bearer token.
{
  const res = await photo({ authorization: `Bearer ${TOKEN}` });
  const body = await res.json();
  check('Authorization: Bearer -> own photo', res.status === 200 && body.status === 'approved', `-> ${res.status} ${JSON.stringify(body).slice(0, 80)}`);
}
// 3. Nothing at all is still refused.
{
  const res = await photo({});
  const body = await res.json();
  check('no credential -> 401', res.status === 401 && body.error === 'no_session', `-> ${res.status} ${JSON.stringify(body)}`);
}
// 4. A forged token is refused.
{
  const res = await photo({ 'x-session-token': 'b'.repeat(64) });
  check('unknown token -> 401', res.status === 401, `-> ${res.status}`);
}
// 5. The website's own path still works with its cookie, unchanged.
{
  const res = await photo({ cookie: `mj_session=${TOKEN}` }, '/api/photo/mine');
  const body = await res.json();
  check('cookie on /api/photo/mine unchanged', res.status === 200 && body.status === 'approved', `-> ${res.status}`);
}
// 6. The token may not act for a different player id.
{
  const res = await photo({ 'x-session-token': TOKEN }, `/api/app/photo/mine?player=${OTHER}`);
  check('token + other player id -> 403', res.status === 403, `-> ${res.status}`);
}
// 7. /api/profile trusts the session, not the player id: the token renames, a bare id does not.
{
  const res = await profile({ 'x-session-token': TOKEN }, { player: PLAYER, nick: 'Ammar2' });
  const body = await res.json();
  check('x-session-token -> rename', res.status === 200 && body.ok === true, `-> ${res.status} ${JSON.stringify(body)}`);
}
{
  const res = await profile({}, { player: PLAYER, nick: 'Ammar3' });
  const body = await res.json();
  check('player id alone -> 401', res.status === 401 && body.error === 'no_session', `-> ${res.status} ${JSON.stringify(body)}`);
}
// 8. Through the worker's own router, not the handler directly: the path must be routed, and the token
//    must open it there too. This is the case that would otherwise 404 in production while passing above.
{
  const env = { DB: stubDb(), ASSETS: { fetch: async () => new Response('asset') }, ADMIN_KEY: 'k' };
  const url = 'https://example.com/api/app/photo/mine';
  const res = await worker.fetch(new Request(url), env);
  const body = await res.json();
  check('router: no credential -> 401 (not 404)', res.status === 401 && body.error === 'no_session', `-> ${res.status} ${JSON.stringify(body)}`);
  const res2 = await worker.fetch(new Request(url, { headers: { 'x-session-token': TOKEN } }), env);
  const body2 = await res2.json();
  check('router: token -> own photo', res2.status === 200 && body2.status === 'approved', `-> ${res2.status} ${JSON.stringify(body2).slice(0, 60)}`);
}
console.log(bad === 0 ? 'ALL PASS' : `${bad} FAILURES`);
process.exit(bad === 0 ? 0 : 1);
