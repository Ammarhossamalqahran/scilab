import puppeteer from 'puppeteer-core';
const OUT = process.env.OUT || '/workspace/shots/gate';
const quizId = '22222222-2222-2222-2222-222222222222';
const quiz = { id: quizId, title: 'عملي الأنسجة — الأسبوع الرابع', count: 1, created: Date.now(), seconds: 900, taken: false };
const browser = await puppeteer.launch({ headless: 'new', executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
page.on('pageerror', (e) => console.log('pageerror:', e.message));
await page.setRequestInterception(true);
page.on('request', (req) => {
  const url = new URL(req.url());
  if (!url.pathname.startsWith('/api/exam')) return req.continue();
  const send = (body, status = 200) => req.respond({ status, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.pathname === '/api/exam/me') return send({ account: { email: 'student@test.local', role: 'student' } });
  if (url.pathname === '/api/exam/quizzes') return send({ role: 'student', quizzes: [quiz] });
  if (url.pathname.endsWith('/start')) return send({ attempt: 'a1', title: quiz.title, seconds: 900, questions: [{ n: 1, prompt: 'الشريحتين دول بيوضحوا إيه؟', options: ['أ', 'ب', 'ج', 'د'], images: ['/schemas/maize-stem.jpg', '/schemas/pine-needle-cross-section.jpg'] }] });
  return send({ ok: true });
});
await page.goto('http://localhost:3000/exam', { waitUntil: 'networkidle2' });
await page.evaluate(() => { localStorage.setItem('scilab-exam-session', 'ex.preview'); localStorage.setItem('scilab-welcome', 'skipped'); });
await page.reload({ waitUntil: 'networkidle2' });
const clickText = async (t) => { const ok = await page.evaluate((x) => { const b = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === x); if (!b) return false; b.click(); return true; }, t); await new Promise((r) => setTimeout(r, 900)); return ok; };
console.log('join', await clickText('ادخل بكود'));
const input = await page.$('.exam-join input');
await input.click();
await input.type('quiz-pass-12345', { delay: 5 });
await new Promise((r) => setTimeout(r, 400));
console.log('start', await clickText('ابدأ'));
await new Promise((r) => setTimeout(r, 2500));
const gate = await page.evaluate(() => ({ gate: !!document.querySelector('.exam-gate'), steps: document.querySelectorAll('.exam-gate-steps li').length, watch: document.querySelector('.exam-gate-watch')?.textContent?.slice(0, 24), install: document.querySelector('.exam-gate a')?.getAttribute('href') }));
console.log('gate', JSON.stringify(gate));
await page.screenshot({ path: `${OUT}/01-gate.png`, fullPage: false });
// Now the extension appears: answer the handshake and the page should walk the student in by itself.
await page.evaluate(() => {
  window.addEventListener('message', (event) => {
    const d = event.data;
    if (!d || d.channel !== 'mijharak-exam-extension' || d.type !== 'ping') return;
    window.postMessage({ channel: 'mijharak-exam-extension', type: 'pong', nonce: d.nonce, version: '1.0.0', id: 'fake' }, window.location.origin);
  });
});
await new Promise((r) => setTimeout(r, 4000));
const paper = await page.evaluate(() => ({ paper: !!document.querySelector('.exam-paper'), imgs: document.querySelectorAll('.exam-q-images img').length, gate: !!document.querySelector('.exam-gate') }));
console.log('paper', JSON.stringify(paper));
await page.screenshot({ path: `${OUT}/02-paper.png`, fullPage: true });
await browser.close();
