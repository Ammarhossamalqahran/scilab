// The exam guard. It marks the page as "extension present" and answers the page's challenge.
//
// The site posts {channel: 'mijharak-exam-extension', type: 'ping', nonce} on the window and expects
// {channel, type: 'pong', nonce, version, id} back within a second. A page that cannot get the answer
// refuses to open a quiz, and the message it shows tells the student to install this extension.
const CHANNEL = 'mijharak-exam-extension';
const VERSION = chrome.runtime.getManifest().version;

// The marker the page also looks for when the answer never arrives: it tells "no extension" apart from
// "an old extension that does not answer", which get different messages.
document.documentElement.setAttribute('data-mijharak-ext', VERSION);

window.addEventListener('message', (event) => {
  if (event.source !== window) return;
  const data = event.data;
  if (!data || data.channel !== CHANNEL || data.type !== 'ping' || typeof data.nonce !== 'string') return;
  window.postMessage({ channel: CHANNEL, type: 'pong', nonce: data.nonce, version: VERSION, id: chrome.runtime.id }, window.location.origin);
});
