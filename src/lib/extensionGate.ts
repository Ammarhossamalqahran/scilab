// The one place the site decides whether the exam extension is present.
//
// The extension (extension/ in this repo) sets a marker on <html> when it loads, and answers a
// challenge: the page posts a random nonce and the extension echoes it back with its version. A stale
// marker with no answer means an old build of the extension, which counts as missing. Changing the
// extension id or the message channel happens here only.
export const EXTENSION_ID = 'mijharak-exam-guard';
export const EXTENSION_VERSION = '1.2.0';
// Where the install button sends a student. The extension is shipped as a folder in the repo for now, so
// this is that folder; swap it for the Chrome Web Store listing the day it is published, here only.
export const EXTENSION_INSTALL_URL = 'https://github.com/Ammarhossamalqahran/scilab/tree/main/extension';
const CHANNEL = 'mijharak-exam-extension';
const MARKER_ATTR = 'data-mijharak-ext';

export type GateState = 'ready' | 'missing' | 'stale';

export async function checkExtension(timeoutMs = 1200): Promise<GateState> {
  const nonce = crypto.randomUUID();
  const answered = await new Promise<string | null>((resolve) => {
    let settled = false;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { channel?: string; type?: string; nonce?: string; version?: string } | null;
      if (!data || data.channel !== CHANNEL || data.type !== 'pong' || data.nonce !== nonce) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      resolve(typeof data.version === 'string' ? data.version : '');
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ channel: CHANNEL, type: 'ping', nonce }, window.location.origin);
    window.setTimeout(() => {
      if (settled) return;
      window.removeEventListener('message', onMessage);
      resolve(null);
    }, timeoutMs);
  });
  if (answered === null) return document.documentElement.hasAttribute(MARKER_ATTR) ? 'stale' : 'missing';
  return answered ? 'ready' : 'stale';
}

// While the install card is showing, keep asking: the moment the extension answers, the student is let in
// without reloading the page. Returns a stop function.
export function waitForExtension(onReady: () => void, intervalMs = 1500): () => void {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    const state = await checkExtension(900);
    if (stopped) return;
    if (state === 'ready') { onReady(); return; }
    window.setTimeout(tick, intervalMs);
  };
  window.setTimeout(tick, intervalMs);
  return () => { stopped = true; };
}

// Ask the extension to sign the server's challenge for starting a quiz. The server binds the nonce to the
// session and the quiz and uses it once, so a signature cannot be copied to another request.
export type GateProof = { nonce: string; sig: string; pub: string };

export async function signChallenge(quizId: string, timeoutMs = 2500, attempt = ''): Promise<GateProof | null> {
  const q = attempt ? `attempt=${encodeURIComponent(attempt)}` : `quiz=${encodeURIComponent(quizId)}`;
  let challenge: { nonce: string } | null = null;
  try {
    const res = await fetch(`/api/exam/gate/challenge?${q}`, { credentials: 'same-origin' });
    if (!res.ok) return null;
    challenge = (await res.json()) as { nonce: string };
  } catch { return null; }
  if (!challenge || typeof challenge.nonce !== 'string') return null;
  const nonce = challenge.nonce;
  const proof = await new Promise<GateProof | null>((resolve) => {
    let settled = false;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { channel?: string; type?: string; nonce?: string; sig?: string; pub?: string } | null;
      if (!data || data.channel !== CHANNEL || data.type !== 'signed' || data.nonce !== nonce) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      resolve(data.sig && data.pub ? { nonce, sig: data.sig, pub: data.pub } : null);
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ channel: CHANNEL, type: 'sign', nonce }, window.location.origin);
    window.setTimeout(() => { if (!settled) { window.removeEventListener('message', onMessage); resolve(null); } }, timeoutMs);
  });
  return proof;
}

// Ask the extension what addresses WebRTC says this browser has. A public address that differs from the
// one the server saw, or no address at all, is a signal the server records on the attempt.
export async function webrtcAddresses(timeoutMs = 2500): Promise<string[]> {
  const nonce = crypto.randomUUID();
  return await new Promise<string[]>((resolve) => {
    let settled = false;
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window) return;
      const data = event.data as { channel?: string; type?: string; nonce?: string; ips?: unknown } | null;
      if (!data || data.channel !== CHANNEL || data.type !== 'net' || data.nonce !== nonce) return;
      settled = true;
      window.removeEventListener('message', onMessage);
      resolve(Array.isArray(data.ips) ? (data.ips as unknown[]).filter((v): v is string => typeof v === 'string').slice(0, 8) : []);
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ channel: CHANNEL, type: 'net', nonce }, window.location.origin);
    window.setTimeout(() => { if (!settled) { window.removeEventListener('message', onMessage); resolve([]); } }, timeoutMs);
  });
}

// Events the extension reports on its own (a cancelled download): the page counts them and they ride the
// next heartbeat. Returns a stop function.
export function onExtensionEvent(handler: (kind: string) => void): () => void {
  const listener = (event: MessageEvent) => {
    if (event.source !== window) return;
    const data = event.data as { channel?: string; type?: string; kind?: string } | null;
    if (!data || data.channel !== CHANNEL || data.type !== 'event' || typeof data.kind !== 'string') return;
    handler(data.kind);
  };
  window.addEventListener('message', listener);
  return () => window.removeEventListener('message', listener);
}
