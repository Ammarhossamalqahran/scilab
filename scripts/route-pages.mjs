// After the Vite build, write one real HTML file per route: the fixed pages, every specimen and
// every labelled diagram. Each file carries its own Arabic title, description, canonical URL,
// share-card tags and readable Arabic content in the markup, so a crawler or a link preview that
// does not run JavaScript still sees the page instead of an empty shell.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// site.config.json is the single place the host lives; everything below derives from it.
const site = JSON.parse(readFileSync('site.config.json', 'utf8'));
const base = site.url;
// Cloudflare serves every prerendered page from <route>/index.html and answers <route> with a
// 307 to <route>/, so the canonical, og:url and sitemap entries all use the served (slash) form.
const pageUrl = (route) => (route === '' || route === '/' ? `${base}/` : `${base}${route}/`);
const html = readFileSync('dist/index.html', 'utf8');

// The page list comes from the app's own data files, so the pages can never drift from the app.
// They are TypeScript, so compile just those three files to plain CommonJS first.
const dataDir = join(tmpdir(), 'scilab-seo-data');
rmSync(dataDir, { recursive: true, force: true });
execFileSync(process.execPath, [
  'node_modules/typescript/bin/tsc',
  'src/data/scientificData.ts',
  'src/data/diagramData.ts',
  'src/data/specimenMedia.ts',
  '--outDir', dataDir,
  '--module', 'commonjs',
  '--moduleResolution', 'node',
  '--target', 'es2022',
  '--skipLibCheck',
  '--esModuleInterop',
], { stdio: 'inherit' });
const require = createRequire(import.meta.url);
const { specimens } = require(join(dataDir, 'scientificData.js'));
const { diagrams, diagramCategories } = require(join(dataDir, 'diagramData.js'));
const { specimenMedia } = require(join(dataDir, 'specimenMedia.js'));

const esc = (value) => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
// Meta descriptions are cut on a word boundary so they read as a sentence, not a chopped string.
const clip = (value, max) => {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[،,.\s]+$/, '')}…`;
};

const departments = [
  { id: 'hematology', ar: 'خلايا الدم', en: 'Blood cells' },
  { id: 'histology', ar: 'الأنسجة', en: 'Tissues' },
  { id: 'microbiology', ar: 'كائنات دقيقة', en: 'Microorganisms' },
  { id: 'parasitology', ar: 'طفيليات', en: 'Parasitology' },
  { id: 'botany', ar: 'شرائح نباتية', en: 'Plant slides' },
  { id: 'aquatic-life', ar: 'كائنات المياه العذبة', en: 'Freshwater life' },
  { id: 'zoology', ar: 'علم الحيوان', en: 'Zoology' },
  { id: 'genetics', ar: 'الانقسام الخلوي والوراثة', en: 'Cell division & genetics' },
];
const deptLabel = (id) => departments.find((item) => item.id === id) ?? { ar: 'شرائح', en: 'Slides' };

const staticStyle = `<style>
  .seo-item{max-width:760px;margin:0 auto;padding:24px 18px 56px;font:16px/1.75 "IBM Plex Sans Arabic",system-ui,sans-serif;color:#1d2420;background:#f7f6f2}
  .seo-item a{color:#1f6b4a}
  .seo-crumbs{font-size:13px;color:#5b635e;margin:0 0 14px}
  .seo-item h1{font:700 30px/1.35 "El Messiri",system-ui,sans-serif;margin:0 0 6px}
  .seo-item h2{font:700 20px/1.4 "El Messiri",system-ui,sans-serif;margin:26px 0 8px}
  .seo-en{color:#5b635e;font-size:14px;margin:0 0 4px}
  .seo-sub{color:#3d443f;margin:0 0 14px}
  .seo-item img{max-width:100%;height:auto;border-radius:10px;display:block;background:#e6e4dc}
  .seo-credit{font-size:12px;color:#6b736d;margin:8px 0 0}
  .seo-item ul,.seo-item ol{padding-inline-start:22px;margin:8px 0}
  .seo-item li{margin:4px 0}
  .seo-links{display:flex;flex-wrap:wrap;gap:10px 18px;margin:24px 0 0;font-size:14px}
  :root[data-theme="dark"] .seo-item{background:#0b0b0b;color:#e9e9e4}
  :root[data-theme="dark"] .seo-item a{color:#8fd6b0}
  :root[data-theme="dark"] .seo-en,:root[data-theme="dark"] .seo-crumbs,:root[data-theme="dark"] .seo-sub,:root[data-theme="dark"] .seo-credit{color:#9aa39d}
</style>`;

const shareImage = (src) => (src && src.startsWith('/') ? `${base}${src}` : src || `${base}/og-preview.jpg`);

// One page: the built index.html with its head swapped for this page's own.
function buildPage({ route, title, description, image, imageAlt, jsonLd, body }) {
  const url = pageUrl(route);
  return html
    .replace('<html lang="en">', '<html lang="ar" dir="rtl">')
    .replace(/<title>.*?<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/(<meta name="description" content=")[^"]*/, `$1${esc(description)}`)
    .replace(/(<meta property="og:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta property="og:description" content=")[^"]*/, `$1${esc(description)}`)
    .replace(/(<meta property="og:url" content=")[^"]*/, `$1${url}`)
    .replace(/(<meta property="og:image" content=")[^"]*/, `$1${esc(shareImage(image))}`)
    .replace(/<meta property="og:image:width" content="\d+" \/>\s*/, '')
    .replace(/<meta property="og:image:height" content="\d+" \/>\s*/, '')
    .replace(/(<meta property="og:image:alt" content=")[^"]*/, `$1${esc(imageAlt || title)}`)
    .replace(/(<meta property="og:locale" content=")[^"]*/, '$1ar_EG')
    .replace(/(<meta name="twitter:title" content=")[^"]*/, `$1${esc(title)}`)
    .replace(/(<meta name="twitter:description" content=")[^"]*/, `$1${esc(description)}`)
    .replace(/(<meta name="twitter:image" content=")[^"]*/, `$1${esc(shareImage(image))}`)
    .replace(/(<link rel="canonical" href=")[^"]*/, `$1${url}`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>`)
    .replace(/<\/head>/, `${staticStyle}\n  </head>`)
    .replace(/<div id="root">[^\n]*/, `<div id="root">${body}</div>`)
    // The page now has real content, so the old "this site needs JavaScript" notice would be wrong.
    .replace(/<noscript>[\s\S]*?<\/noscript>/, '<noscript><p dir="rtl" lang="ar" style="padding:16px;font:16px/1.7 sans-serif">دي نسخة نصية من الصفحة للقراءة والبحث. المجهر والاختبارات التفاعلية محتاجة JavaScript.</p></noscript>');
}

function writePage(route, page) {
  const dir = `dist${route}`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(`${dir}/index.html`, page);
}

const jsonLdFor = ({ route, title, description, image, about }) => ({
  '@context': 'https://schema.org',
  '@type': 'LearningResource',
  name: title,
  description,
  url: pageUrl(route),
  inLanguage: 'ar',
  learningResourceType: about,
  isPartOf: { '@type': 'WebSite', name: 'مجهرك', url: `${base}/` },
  publisher: { '@type': 'Person', name: 'Ammar Hossam Alqahran' },
  ...(image ? { image: shareImage(image) } : {}),
});

const siteLinks = (extra = '') => `<nav class="seo-links"><a href="/microscope">المجهر الافتراضي</a><a href="/exams">الامتحانات العملية</a><a href="/schemas">الرسومات المسمّاة</a><a href="/spot">سبوت تيست</a>${extra}</nav>`;

// ---- the fixed pages ----
const pages = {
  microscope: ['Virtual microscope | مجهرك / المجهر الافتراضي', 'Examine hundreds of real prepared slides with adjustable magnification, focus and light. / افحص مئات الشرائح المجهرية الحقيقية مع التحكم في التكبير والبؤرة والإضاءة.'],
  exams: ['Practical exam practice | مجهرك / تدريب الامتحان العملي', 'Practise identifying slides and structures with practical-exam style questions. / تدرّب على التعرف على الشرائح والتراكيب بأسئلة بنمط الامتحان العملي.'],
  study: ['Specimen flashcards | مجهرك / فلاش كاردز العينات', 'Study microscope specimens with flashcards. / ذاكر عينات المجهر بالفلاش كاردز.'],
  daily: ['Specimen of the day | مجهرك / عينة اليوم', 'A new microscope specimen every day. / عينة مجهرية جديدة كل يوم.'],
  compare: ['Compare slides | مجهرك / مقارنة العينات', 'Put two microscope specimens side by side. / حط عينتين مجهريتين جنب بعض.'],
  challenge: ['60-second challenge | مجهرك / تحدي الـ 60 ثانية', 'Name as many specimens as you can in one minute. / اعرف أكبر عدد من العينات في دقيقة.'],
  spot: ['Spot test | مجهرك / سبوت تيست', 'Practical-style spot test: one slide at a time with a timer, then your score and mistakes. / سبوت تيست زي العملي: شريحة كل مرة بوقت محدد، وبعدها نتيجتك وغلطاتك.'],
  mock: ['Timed practical mock | مجهرك / امتحان عملي شامل بالوقت', 'Five slides, five minutes for the whole paper, mixed question types and one score. / خمس شرائح، خمس دقايق للورقة كلها، أنواع أسئلة مختلفة، ونتيجة واحدة.'],
  schemas: ['Labelled diagrams (schemas) | مجهرك / الرسومات المسمّاة', 'Study labelled biology diagrams and slide drawings for practical exams. / ادرس الرسومات المسمّاة وشرائح الرسم لامتحان العملي.'],
  path: ['Study path in 7 days | مجهرك / مسار المادة في ٧ أيام', 'Pick your subject and unit and get its slides split over seven days before the practical. / اختار مادتك والوحدة وخد شرائحها مقسومة على ٧ أيام قبل العملي.'],
};
// Each fixed route gets its own readable body, not just a title: a crawler, a link preview or a
// browser with JavaScript off sees the real page instead of the app's loading skeleton. The app
// replaces this block the moment React mounts, so a student sees the same page as before.
const deptCounts = departments
  .map((dept) => ({ ...dept, count: specimens.filter((specimen) => specimen.department === dept.id).length }))
  .filter((dept) => dept.count > 0);
const diagramCounts = diagramCategories
  .map((category) => ({ ...category, count: diagrams.filter((diagram) => diagram.category === category.id).length }))
  .filter((category) => category.count > 0);
const sampleSpecimens = (count) => specimens.slice(0, count);
const specimenList = (list) => `<ul>${list.map((specimen) => `<li><a href="/specimen/${esc(specimen.id)}">${esc(specimen.title.ar)}</a> — ${esc(specimen.subtitle.ar)}</li>`).join('')}</ul>`;
const deptList = `<ul>${deptCounts.map((dept) => `<li>${esc(dept.ar)} — ${dept.count} شريحة</li>`).join('')}</ul>`;

const fixed = {
  microscope: {
    h1: 'المجهر الافتراضي',
    lead: `افتح شريحة مجهرية حقيقية في المتصفح، كبّرها على مراحل، وظبط البؤرة والإضاءة، واقرأ الملاحظات المكتوبة على الشريحة. ${specimens.length} شريحة جاهزة للفحص.`,
    more: `<h2>الشرائح حسب القسم</h2>${deptList}<h2>جرّب شريحة</h2>${specimenList(sampleSpecimens(8))}`,
  },
  exams: {
    h1: 'تدريب الامتحان العملي',
    lead: 'أسئلة بنمط امتحان العملي على شرائح حقيقية: تكتب اسم التركيب اللي في الصورة، وتاخد نتيجتك في الآخر. الامتحانات اللي بيحطها الدكتور بتفتح بعد تثبيت إضافة مجهرك في المتصفح.',
    more: `<h2>أنواع التدريب</h2><ul><li><a href="/spot">سبوت تيست</a> — شريحة كل مرة بوقت.</li><li><a href="/mock">امتحان شامل بالوقت</a> — خمس شرائح ونتيجة واحدة.</li><li><a href="/challenge">تحدي ٦٠ ثانية</a> — اعرف أكبر عدد في دقيقة.</li></ul>`,
  },
  study: {
    h1: 'فلاش كاردز العينات',
    lead: 'ذاكر الشرائح ببطاقات: تشوف الصورة، تحاول تفتكر الاسم والتركيب، وبعدها تشوف الإجابة.',
    more: `<h2>من نفس الموقع</h2>${siteLinks('<a href="/path">مسار المادة</a>')}`,
  },
  daily: {
    h1: 'عينة اليوم',
    lead: 'كل يوم شريحة جديدة بتظهر في الصفحة الأولى، عشان تفضل شايف شرائح جديدة من غير ما تدور.',
    more: `<h2>شرائح للبداية</h2>${specimenList(sampleSpecimens(6))}`,
  },
  compare: {
    h1: 'مقارنة العينات',
    lead: 'حط عينتين جنب بعض في نفس الشاشة وقارن الشكل والتركيب والتكبير، بدل ما تفتكر واحدة وتنسى التانية.',
    more: `<h2>الشرائح حسب القسم</h2>${deptList}`,
  },
  challenge: {
    h1: 'تحدي الـ ٦٠ ثانية',
    lead: 'دقيقة واحدة، وشرائح بتظهر ورا بعضها: اكتب الاسم الصح لأكبر عدد تقدر عليه، واسمك يطلع في لوحة الشرف.',
    more: `<h2>الشرائح حسب القسم</h2>${deptList}`,
  },
  spot: {
    h1: 'سبوت تيست',
    lead: 'زي العملي بالظبط: شريحة كل مرة، وقت محدد، وبعد ما تخلص تشوف نتيجتك والأسماء اللي غلطت فيها.',
    more: `<h2>جرّب شريحة</h2>${specimenList(sampleSpecimens(6))}`,
  },
  mock: {
    h1: 'امتحان عملي شامل بالوقت',
    lead: 'خمس شرائح وخمس دقايق للورقة كلها، أنواع أسئلة مختلفة، ونتيجة واحدة في الآخر — أقرب حاجة لامتحان العملي.',
    more: `<h2>قبل ما تبدأ</h2><ul><li><a href="/spot">سبوت تيست</a> للتدريب السريع.</li><li><a href="/path">مسار المادة</a> لو معاك أسبوع قبل الامتحان.</li></ul>`,
  },
  schemas: {
    h1: 'الرسومات المسمّاة',
    lead: `${diagrams.length} رسم ولوحة مسمّاة لأجزاء الجسم والأنسجة والأجهزة، كل واحدة بتراكيبها ووظيفة كل تركيب.`,
    more: `<h2>الأقسام</h2><ul>${diagramCounts.map((category) => `<li>${esc(category.title.ar)} — ${category.count} رسم</li>`).join('')}</ul><h2>رسومات للبداية</h2><ul>${diagrams.slice(0, 8).map((diagram) => `<li><a href="/schemas/${esc(diagram.id)}">${esc(diagram.title.ar)}</a></li>`).join('')}</ul>`,
  },
};

const fixedBody = (route, title, description) => {
  const page = fixed[route];
  if (!page) return `<main class="seo-item" dir="rtl" lang="ar"><h1>${esc(title)}</h1><p>${esc(description)}</p>${siteLinks()}</main>`;
  return `<main class="seo-item" dir="rtl" lang="ar">
<nav class="seo-crumbs"><a href="/">مجهرك</a> › ${esc(page.h1)}</nav>
<h1>${esc(page.h1)}</h1>
<p>${esc(page.lead)}</p>
${page.more}
${siteLinks()}
</main>`;
};

for (const [route, [title, desc]] of Object.entries(pages)) {
  if (route === 'path') continue; // the study-path page below has its own, longer body
  writePage(`/${route}`, buildPage({
    route: `/${route}`,
    title,
    description: desc,
    jsonLd: jsonLdFor({ route: `/${route}`, title, description: desc, about: 'Web application' }),
    body: fixedBody(route, title, desc),
  }));
}

// ---- the home page: the same, with the site's own entry points ----
const homeTitle = 'مجهرك | المجهر الافتراضي والامتحانات العملية';
const homeDescription = clip('مجهرك: مجهر افتراضي مجاني لطلبة كلية العلوم — شرائح مجهرية حقيقية، رسومات مسمّاة، وتدريب على امتحان العملي بالعربي والإنجليزي.', 155);
writePage('/', buildPage({
  route: '/',
  title: homeTitle,
  description: homeDescription,
  jsonLd: jsonLdFor({ route: '/', title: homeTitle, description: homeDescription, about: 'Virtual biology lab' }),
  body: `<main class="seo-item" dir="rtl" lang="ar">
<h1>مجهرك — المجهر الافتراضي والامتحانات العملية</h1>
<p class="seo-en" lang="en" dir="ltr">Mijharak — a free virtual biology lab</p>
<p>مجهرك موقع مجاني لطلبة كلية العلوم: تفتح شريحة مجهرية حقيقية، تكبّرها وتظبط البؤرة، تذاكر عليها، وتتدرب على أسئلة العملي. المحتوى بالعربي والإنجليزي.</p>
<h2>ابدأ من هنا</h2>
<ul>
<li><a href="/microscope">المجهر الافتراضي</a> — ${specimens.length} شريحة مجهرية.</li>
<li><a href="/schemas">الرسومات المسمّاة</a> — ${diagrams.length} رسم ولوحة.</li>
<li><a href="/exams">تدريب الامتحان العملي</a> — أسئلة بنمط العملي ونتيجة في الآخر.</li>
<li><a href="/path">مسار المادة في ٧ أيام</a> — لو معاك أسبوع قبل الامتحان.</li>
<li><a href="/spot">سبوت تيست</a> · <a href="/mock">امتحان شامل بالوقت</a> · <a href="/challenge">تحدي ٦٠ ثانية</a></li>
</ul>
<h2>الشرائح حسب القسم</h2>
${deptList}
<h2>جرّب شريحة</h2>
${specimenList(sampleSpecimens(8))}
${siteLinks()}
</main>`,
}));

// ---- the study path page: its own title and real content, not just the app shell ----
const pathTitle = 'مسار المادة في ٧ أيام | مجهرك';
const pathDescription = clip('اختار مادتك والوحدة اللي هتمتحن فيها، وخد شرائحها مقسومة على ٧ أيام قبل العملي مع علامة لكل يوم خلصته.', 155);
const pathSubjects = departments
  .map((dept) => ({ ...dept, count: specimens.filter((specimen) => specimen.department === dept.id).length }))
  .filter((dept) => dept.count > 0);
const pathBody = `<main class="seo-item" dir="rtl" lang="ar">
<nav class="seo-crumbs"><a href="/">مجهرك</a> › مسار المادة</nav>
<h1>مسار المادة في ٧ أيام</h1>
<p>اختار المادة والوحدة اللي هتمتحن فيها، والموقع يقسم شرائح الوحدة على ٧ أيام قبل العملي: كل يوم فيه شرائحه، وعلم على اليوم اللي خلصته، ولينك لكل شريحة في المجهر.</p>
<h2>المواد</h2>
<ul>${pathSubjects.map((dept) => `<li>${esc(dept.ar)} — ${dept.count} شريحة</li>`).join('')}</ul>
<h2>الوحدات</h2>
<p>الوحدات جوه كل مادة تجميعات حسب عنوان الشريحة (مثال: الأنسجة فيها العضلات، العظم والغضروف، الغدد، الجلد والشعر، الجهاز الهضمي، الجهاز العصبي، الجهاز التناسلي، الأوعية الدموية، الكلى، الرئة، النسيج الضام، النسيج الطلائي). الترتيب جوه الوحدة هو ترتيب الموقع، مش ترتيب منهج رسمي، والترم بيتحفظ مع خطتك زي ما انت مختارها.</p>
${siteLinks(`<a href="/path">افتح مسار المادة</a>`)}
</main>`;
writePage('/path', buildPage({
  route: '/path',
  title: pathTitle,
  description: pathDescription,
  jsonLd: jsonLdFor({ route: '/path', title: pathTitle, description: pathDescription, about: 'Study plan' }),
  body: pathBody,
}));

// ---- every specimen gets its own page ----
const byDepartment = new Map(departments.map((dept) => [dept.id, []]));
for (const specimen of specimens) byDepartment.get(specimen.department)?.push(specimen);
for (const list of byDepartment.values()) list.sort((a, b) => a.title.ar.localeCompare(b.title.ar, 'ar'));

const specimenRoutes = [];
for (const specimen of specimens) {
  const route = `/specimen/${specimen.id}`;
  const media = specimenMedia[specimen.id];
  const dept = deptLabel(specimen.department);
  const title = `${specimen.title.ar} | مجهرك`;
  const description = clip(`شريحة مجهرية من قسم ${dept.ar}: ${specimen.description.ar}`, 155);
  const siblings = (byDepartment.get(specimen.department) ?? [])
    .filter((item) => item.id !== specimen.id)
    .slice(0, 8);
  const body = `<main class="seo-item" dir="rtl" lang="ar">
<nav class="seo-crumbs"><a href="/">مجهرك</a> › <a href="/microscope">المجهر الافتراضي</a> › ${esc(dept.ar)}</nav>
<h1>${esc(specimen.title.ar)}</h1>
<p class="seo-en" lang="en" dir="ltr">${esc(specimen.title.en)}</p>
<p class="seo-sub">${esc(specimen.subtitle.ar)}</p>
${media ? `<figure style="margin:0"><img src="${esc(media.src)}" alt="${esc(`${specimen.title.ar} — صورة مجهرية`)}" width="900" height="675"><figcaption class="seo-credit">الصورة: ${esc(media.title)} — ${esc(media.author)} (${esc(media.license)}) · <a href="${esc(media.sourceUrl)}" rel="nofollow noopener">المصدر</a></figcaption></figure>` : ''}
<p>${esc(specimen.description.ar)}</p>
${specimen.facts.length ? `<h2>ملاحظات على الشريحة</h2><ul>${specimen.facts.map((fact) => `<li>${esc(fact.ar)}</li>`).join('')}</ul>` : ''}
${siblings.length ? `<h2>شرائح تانية من ${esc(dept.ar)}</h2><ul>${siblings.map((item) => `<li><a href="/specimen/${esc(item.id)}">${esc(item.title.ar)}</a></li>`).join('')}</ul>` : ''}
${siteLinks(`<a href="/specimen/${esc(specimen.id)}">افتح الشريحة في المجهر</a>`)}
</main>`;
  writePage(route, buildPage({
    route,
    title,
    description,
    image: media?.src,
    imageAlt: `${specimen.title.ar} — صورة مجهرية من ${dept.ar}`,
    jsonLd: jsonLdFor({ route, title, description, image: media?.src, about: 'Microscope slide' }),
    body,
  }));
  specimenRoutes.push(route);
}

// ---- every labelled diagram gets its own page ----
const diagramRoutes = [];
for (const diagram of diagrams) {
  const route = `/schemas/${diagram.id}`;
  const category = diagramCategories.find((item) => item.id === diagram.category);
  const title = `${diagram.title.ar} | مجهرك`;
  const description = clip(`رسم مسمّى تفاعلي (${category?.title.ar ?? 'أحياء'}): ${diagram.summary.ar}`, 155);
  const structures = diagram.structures.slice(0, 20);
  const body = `<main class="seo-item" dir="rtl" lang="ar">
<nav class="seo-crumbs"><a href="/">مجهرك</a> › <a href="/schemas">الرسومات المسمّاة</a> › ${esc(category?.title.ar ?? '')}</nav>
<h1>${esc(diagram.title.ar)}</h1>
<p class="seo-en" lang="en" dir="ltr">${esc(diagram.title.en)}</p>
<p class="seo-sub">${esc(diagram.summary.ar)}</p>
${diagram.photo ? `<figure style="margin:0"><img src="${esc(diagram.photo.src)}" alt="${esc(`${diagram.title.ar} — لوحة مسمّاة`)}"><figcaption class="seo-credit">الصورة: ${esc(diagram.photo.title)} — ${esc(diagram.photo.author)} (${esc(diagram.photo.license)}) · <a href="${esc(diagram.photo.sourceUrl)}" rel="nofollow noopener">المصدر</a></figcaption></figure>` : ''}
<h2>التراكيب على اللوحة (${diagram.structures.length})</h2>
<ol>${structures.map((structure) => `<li><strong>${esc(structure.name.ar)}</strong> — ${esc(structure.function.ar)}</li>`).join('')}</ol>
<p class="seo-credit">${esc(diagram.disclaimer.ar)}</p>
${siteLinks()}
</main>`;
  writePage(route, buildPage({
    route,
    title,
    description,
    image: diagram.photo?.src,
    imageAlt: `${diagram.title.ar} — لوحة مسمّاة`,
    jsonLd: jsonLdFor({ route, title, description, image: diagram.photo?.src, about: 'Labelled diagram' }),
    body,
  }));
  diagramRoutes.push(route);
}

// ---- sitemap: every page above ----
const today = new Date().toISOString().slice(0, 10);
const routes = ['', ...Object.keys(pages).map((route) => `/${route}`), ...specimenRoutes, ...diagramRoutes];
const uniqueRoutes = [...new Set(routes)];
const urls = uniqueRoutes.map((route) => `  <url><loc>${pageUrl(route)}</loc><lastmod>${today}</lastmod></url>`).join('\n');
writeFileSync('dist/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);

writeFileSync('dist/robots.txt', `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\n\nSitemap: ${base}/sitemap.xml\n`);
console.log(`route pages: ${Object.keys(pages).join(', ')}`);
console.log(`specimen pages: ${specimenRoutes.length}, diagram pages: ${diagramRoutes.length}, sitemap urls: ${uniqueRoutes.length}`);
