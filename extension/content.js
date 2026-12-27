// The exam guard. It answers the page's ping and signs the server's challenge.
//
// The site posts {channel: 'mijharak-exam-extension', type: 'ping', nonce} and expects
// {channel, type: 'pong', nonce, version, id} back within a second.
//
// It also signs the server-issued challenge for starting a quiz: {type: 'sign', nonce} gets back
// {type: 'signed', nonce, sig, pub}. The keypair is made once and kept in the extension's own storage,
// which page scripts cannot read. A copied signature is useless because each nonce is single use and
// bound to the session and the quiz on the server.
const CHANNEL = 'mijharak-exam-extension';
const VERSION = chrome.runtime.getManifest().version;

// The background cancels downloads; it tells us so the page can put it on the paper's record.
chrome.runtime.onMessage.addListener((msg) => {
  if (msg && msg.mijharak === 'download-blocked') {
    window.postMessage({ channel: 'mijharak-exam-extension', type: 'event', kind: 'download' }, window.location.origin);
  }
});
const KEY_STORE = 'mijharak-exam-key';

document.documentElement.setAttribute('data-mijharak-ext', VERSION);

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function keypair() {
  const stored = await chrome.storage.local.get(KEY_STORE);
  const saved = stored && stored[KEY_STORE];
  if (saved && saved.priv && saved.pub) {
    try {
      const priv = await crypto.subtle.importKey('jwk', saved.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
      return { priv, pub: saved.pub };
    } catch { /* fall through and make a new one */ }
  }
  const made = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const privJwk = await crypto.subtle.exportKey('jwk', made.privateKey);
  const pub = b64(await crypto.subtle.exportKey('spki', made.publicKey));
  await chrome.storage.local.set({ [KEY_STORE]: { priv: privJwk, pub } });
  const priv = await crypto.subtle.importKey('jwk', privJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return { priv, pub };
}

async function sign(nonce) {
  const { priv, pub } = await keypair();
  const sig = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, priv, new TextEncoder().encode(nonce));
  return { sig: b64(sig), pub };
}

// What WebRTC says this browser's own addresses are. Gathered from ICE candidates, no media, nothing sent
// anywhere: the addresses only go to the page, and the server compares them with the address it saw.
async function gather(timeoutMs = 1500) {
  const found = new Set();
  let pc;
  try {
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pc.createDataChannel('x');
    pc.onicecandidate = (e) => {
      const c = e.candidate && e.candidate.candidate;
      if (!c) return;
      const m = c.match(/(\d{1,3}(?:\.\d{1,3}){3}|[a-f0-9]{1,4}(?::[a-f0-9]{0,4}){2,7})/i);
      if (m) found.add(m[1]);
    };
    await pc.setLocalDescription(await pc.createOffer());
    await new Promise((resolve) => {
      const done = () => resolve();
      pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') done(); };
      setTimeout(done, timeoutMs);
    });
  } catch { /* WebRTC blocked: an empty list is itself a signal */ }
  try { if (pc) pc.close(); } catch { /* ignore */ }
  return [...found].slice(0, 8);
}

window.addEventListener('message', async (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.channel !== CHANNEL || typeof data.nonce !== 'string') return;
  if (data.type === 'ping') {
    window.postMessage({ channel: CHANNEL, type: 'pong', nonce: data.nonce, version: VERSION, id: chrome.runtime.id }, window.location.origin);
    return;
  }
  if (data.type === 'net') {
    gather().then((ips) => window.postMessage({ channel: CHANNEL, type: 'net', nonce: data.nonce, ips }, window.location.origin))
      .catch(() => window.postMessage({ channel: CHANNEL, type: 'net', nonce: data.nonce, ips: [] }, window.location.origin));
    return;
  }
  if (data.type === 'sign') {
    try {
      const { sig, pub } = await sign(data.nonce);
      window.postMessage({ channel: CHANNEL, type: 'signed', nonce: data.nonce, sig, pub }, window.location.origin);
    } catch {
      window.postMessage({ channel: CHANNEL, type: 'signed', nonce: data.nonce, sig: '', pub: '' }, window.location.origin);
    }
  }
});
