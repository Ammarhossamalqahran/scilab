import puppeteer from 'puppeteer-core';

// Preview the doctor's quiz builder without a real doctor account: the exam API is stubbed in the page,
// and everything else is the real app served by vite on :3000.
const OUT = process.env.OUT || '/workspace/shots/builder';
const BASE = process.env.BASE || 'http://localhost:3000';
const quizId = '11111111-1111-1111-1111-111111111111';

const quiz = { id: quizId, title: 'عملي الأنسجة — الأسبوع الرابع', seconds: 900, status: 'draft', open: true, round: 1 };
const questions = [
  {
    id: 'q1',
    prompt: 'الشريحة دي بتوضح إيه؟',
    options: ['خلايا طلائية من بطانة الخد', 'مقطع في الكبد', 'كرة دم محيطية', 'عضلة قلبية'],
    right: 0,
    image: '/schemas/kidney-renal-corpuscle.jpg',
    approved: true,
  },
];

const browser = await puppeteer.launch({ headless: 'new', executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--font-render-hinting=none'] });
const page = await browser.newPage();
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
page.on('console', (m) => { if (m.type() === 'error') console.log('console error:', m.text()); });

await page.setRequestInterception(true);
page.on('request', (req) => {
  const url = new URL(req.url());
  if (!url.pathname.startsWith('/api/exam')) return req.continue();
  const send = (body) => req.respond({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  if (url.pathname === '/api/exam/me') return send({ account: { email: 'doctor@test.local', role: 'doctor' } });
  if (url.pathname === '/api/exam/quizzes') return send({ role: 'doctor', quizzes: [{ ...quiz, count: 1, attempts: 0 }] });
  if (url.pathname === `/api/exam/quizzes/${quizId}`) return send({ quiz, questions });
  if (url.pathname.endsWith('/question')) return send({ questions, index: questions.length });
  return send({ ok: true, questions, status: 'draft', round: 1, open: true });
});

await page.goto(BASE + '/exam', { waitUntil: 'networkidle2', timeout: 45000 });
await page.evaluate(() => { localStorage.setItem('scilab-exam-session', 'ex.preview'); localStorage.setItem('scilab-welcome', 'skipped'); });
await page.reload({ waitUntil: 'networkidle2' });

const clickText = async (text) => {
  const ok = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('button, a')].find((b) => b.textContent?.trim().includes(t));
    if (!el) return false;
    el.click();
    return true;
  }, text);
  if (!ok) throw new Error('missing button: ' + text);
  await new Promise((r) => setTimeout(r, 700));
};

// The site's first-visit name card covers the top of the page; skip it the way a student would.
await page.evaluate(() => {
  const skip = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'تخطى');
  skip?.click();
});
await new Promise((r) => setTimeout(r, 500));

await clickText('الأسئلة');
await new Promise((r) => setTimeout(r, 800));
await page.screenshot({ path: `${OUT}/01-builder.png`, fullPage: true });

// Upload a picture from "the doctor's device" into the question form.
const fileInput = await page.$('.exam-upload input[type=file]');
await fileInput.uploadFile('/workspace/mijharak/public/schemas/maize-stem.jpg');
await new Promise((r) => setTimeout(r, 1200));
const promptBox = await page.$('.exam-field textarea');
await promptBox.click();
await promptBox.type('الشريحة دي بتوضح إيه؟', { delay: 5 });
const optionInputs = await page.$$('.exam-option input:not([type=radio])');
const texts = ['خلايا طلائية من بطانة الخد', 'مقطع في ساق الذرة', 'كرة دم محيطية', 'عضلة قلبية'];
for (let i = 0; i < optionInputs.length; i++) {
  await optionInputs[i].click();
  await optionInputs[i].type(texts[i] ?? '', { delay: 5 });
}
await new Promise((r) => setTimeout(r, 500));
await page.evaluate(() => document.querySelector('.exam-image-pick')?.scrollIntoView({ block: 'center' }));
await new Promise((r) => setTimeout(r, 400));
await page.screenshot({ path: `${OUT}/02-uploading.png` });
const state = await page.evaluate(() => ({
  preview: document.querySelector('.exam-image-preview')?.getAttribute('src')?.slice(0, 30) ?? null,
  empty: !!document.querySelector('.exam-image-empty'),
}));
console.log('upload state', JSON.stringify(state));
await clickText('احفظ واعتمد');
await new Promise((r) => setTimeout(r, 900));
await page.screenshot({ path: `${OUT}/04-saved.png`, fullPage: true });

// Also open the site-slide picker, to show the other source of pictures.
await clickText('اختار من شرائح الموقع');
await new Promise((r) => setTimeout(r, 700));
await page.screenshot({ path: `${OUT}/03-picker.png`, fullPage: true });

console.log(JSON.stringify({ shots: ['01-builder.png', '02-uploading.png', '03-picker.png'] }));
await browser.close();
