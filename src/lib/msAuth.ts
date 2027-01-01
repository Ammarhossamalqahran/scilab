import { agreedTerms } from './terms';
import { playerId, saveNick, saveAvatar } from './leaderboardApi';

// Microsoft sign-in for the university accounts. Same shape as the Google path: a full-page redirect out,
// a one-time code back, and the server exchanges and verifies it. The client never sees a secret; the
// code verifier stays on this device and is sent once with the code.
type MsConfig = { clientId: string; tenant: string; redirect: string };
let cfg: Promise<MsConfig> | null = null;
export function msConfig(): Promise<MsConfig> {
  cfg ??= fetch('/api/ms/config').then((r) => r.json()).then((d: MsConfig) => d).catch(() => ({ clientId: '', tenant: 'common', redirect: '' }));
  return cfg;
}
export async function msAvailable(): Promise<boolean> {
  const c = await msConfig();
  return !!c.clientId;
}

const PENDING = 'scilab-ms-pending';
const b64u = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const rand = (n: number) => b64u(crypto.getRandomValues(new Uint8Array(n)).buffer);

export async function startMicrosoft(): Promise<boolean> {
  const c = await msConfig();
  if (!c.clientId) return false;
  const verifier = rand(48);
  const nonce = rand(16).replace(/[^a-zA-Z0-9]/g, '').slice(0, 24);
  const challenge = b64u(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  const redirect = `${window.location.origin}/`;
  try { window.localStorage.setItem(PENDING, JSON.stringify({ verifier, nonce, at: Date.now(), redirect })); } catch { return false; }
  const q = new URLSearchParams({
    client_id: c.clientId,
    response_type: 'code',
    redirect_uri: redirect,
    response_mode: 'query',
    scope: 'openid profile email',
    nonce,
    state: 'scilab',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    prompt: 'select_account',
  });
  window.location.assign(`https://login.microsoftonline.com/${c.tenant || 'common'}/oauth2/v2.0/authorize?${q}`);
  return true;
}

// Runs at app start: if the address carries a code from Microsoft, finish the sign-in and clean the URL.
export async function completeMicrosoftFromQuery(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  if (!code || state !== 'scilab') return;
  let pending: { verifier?: string; nonce?: string; at?: number; redirect?: string } | null = null;
  try { pending = JSON.parse(window.localStorage.getItem(PENDING) ?? 'null'); window.localStorage.removeItem(PENDING); } catch { /* ignored */ }
  params.delete('code'); params.delete('state');
  window.history.replaceState(null, '', window.location.pathname + (params.toString() ? `?${params}` : '') + window.location.hash);
  if (!pending?.verifier || !pending.nonce || !pending.at || Date.now() - pending.at > 900_000) return;
  try {
    const res = await fetch('/api/ms/signin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code, verifier: pending.verifier, nonce: pending.nonce, terms: agreedTerms(), redirect: pending.redirect ?? `${window.location.origin}/` }),
    });
    const data = await res.json().catch(() => ({})) as { player?: string; nick?: string; avatar?: string | null };
    if (!res.ok || typeof data.player !== 'string' || typeof data.nick !== 'string') return;
    try { window.localStorage.setItem('scilab-player-id', data.player); window.localStorage.setItem('scilab-signed-in', '1'); } catch { /* ignored */ }
    saveNick(data.nick);
    if (typeof data.avatar === 'string') saveAvatar(data.avatar);
    window.location.reload();
  } catch { /* the sign-in simply did not complete */ }
}

// Used by the sign-in cards: the button only appears when the app registration exists.
export const msEnabled = () => msAvailable();
export const msPlayerId = playerId;
