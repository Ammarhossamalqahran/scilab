// The one place the site decides whether the exam extension is present.
//
// The extension (extension/ in this repo) sets a marker on <html> when it loads, and answers a
// challenge: the page posts a random nonce and the extension echoes it back with its version. A stale
// marker with no answer means an old build of the extension, which counts as missing. Changing the
// extension id or the message channel happens here only.
export const EXTENSION_ID = 'mijharak-exam-guard';
export const EXTENSION_VERSION = '1.0.0';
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
