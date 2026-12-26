import puppeteer from 'puppeteer-core';
const browser = await puppeteer.launch({ headless: 'new', executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto('https://example.com', { waitUntil: 'domcontentloaded' });
// Play the extension: stub chrome.runtime and run the real content script in the page.
await page.evaluate(() => {
  const runtime = { id: 'test-extension-id', getManifest: () => ({ version: '1.0.0' }) };
  try { Object.defineProperty(window.chrome, 'runtime', { value: runtime, configurable: true }); }
  catch { window.chrome = { runtime }; }
});
const src = (await import('node:fs/promises')).readFile('extension/content.js', 'utf8');
await page.addScriptTag({ content: await src });
const result = await page.evaluate(async () => {
  const nonce = crypto.randomUUID();
  const pong = await new Promise((resolve) => {
    const onMessage = (event) => {
      const d = event.data;
      if (!d || d.channel !== 'mijharak-exam-extension' || d.type !== 'pong' || d.nonce !== nonce) return;
      window.removeEventListener('message', onMessage);
      resolve(d);
    };
    window.addEventListener('message', onMessage);
    window.postMessage({ channel: 'mijharak-exam-extension', type: 'ping', nonce }, window.location.origin);
    setTimeout(() => resolve(null), 1500);
  });
  return { pong, marker: document.documentElement.getAttribute('data-mijharak-ext') };
});
console.log(JSON.stringify(result));
await browser.close();
