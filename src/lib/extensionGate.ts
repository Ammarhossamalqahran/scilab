// The one place the site decides whether the exam extension is present.
//
// The extension (extension/ in this repo) sets a marker on <html> when it loads, and answers a
// challenge: the page posts a random nonce and the extension echoes it back with its version. A stale
// marker with no answer means an old build of the extension, which counts as missing. Changing the
// extension id or the message channel happens here only.
export const EXTENSION_ID = 'mijharak-exam-guard';
export const EXTENSION_VERSION = '1.0.0';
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
