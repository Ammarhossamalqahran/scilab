// Builds the two JSON files the app-facing API serves: every slide, and the question bank that the
// site already builds in the browser. They are generated here, from the same data modules the site
// imports, so the server and the client can never disagree about a slide or a question.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const outDir = 'public/api';
mkdirSync(outDir, { recursive: true });

// Compiled inside the repo (not the system temp dir) so the compiled modules can resolve react and
// react-dom from node_modules when the schemas step renders the plates below. Gitignored.
const dataDir = join(process.cwd(), '.api-build');
rmSync(dataDir, { recursive: true, force: true });
execFileSync(process.execPath, [
  'node_modules/typescript/bin/tsc',
  'src/data/scientificData.ts',
  'src/data/specimenMedia.ts',
  'src/data/clinicalNotes.ts',
  'src/data/plantNotes.ts',
  'src/data/animalNotes.ts',
  'src/data/subcategories.ts',
  'src/data/departments.ts',
  'src/lib/lookAlikes.ts',
  // The plate artwork is a React component, so the schemas step below renders it here at build time.
  'src/data/diagramData.ts',
  'src/schemas/DiagramArtwork.tsx',
  'src/app/PreferencesContext.tsx',
  '--outDir', dataDir,
  '--jsx', 'react-jsx',
  '--module', 'commonjs',
  '--moduleResolution', 'node',
  '--target', 'es2022',
  '--skipLibCheck',
  '--esModuleInterop',
], { stdio: 'inherit' });
// The repo is an ES module package, so the compiled CommonJS output needs its own package.json to be
// read as CommonJS by require().
writeFileSync(join(dataDir, 'package.json'), '{"type":"commonjs"}');

const require = createRequire(import.meta.url);
const { specimens } = require(join(dataDir, 'data/scientificData.js'));
const { specimenMedia } = require(join(dataDir, 'data/specimenMedia.js'));
const { clinicalNotes } = require(join(dataDir, 'data/clinicalNotes.js'));
const { plantNotes } = require(join(dataDir, 'data/plantNotes.js'));
const { animalNotes } = require(join(dataDir, 'data/animalNotes.js'));
const { lookAlikeIds } = require(join(dataDir, 'lib/lookAlikes.js'));
const { departments, departmentCounts } = require(join(dataDir, 'data/departments.js'));

const noteOf = (id) => clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id];

// One object per slide, the shape the Android app reads.
// The "same section" row and the photo credit are read straight from the same sources the specimen page
// uses: the department's own order for the row, and the media record for the licence line.
// Same row the specimen page prints under "شرائح تانية من <section>": the whole section, Arabic title order,
// the slide itself removed, first eight kept (scripts/route-pages.mjs does exactly this).
const byDepartment = new Map();
for (const s of specimens) {
  if (!byDepartment.has(s.department)) byDepartment.set(s.department, []);
  byDepartment.get(s.department).push(s);
}
for (const list of byDepartment.values()) list.sort((a, b) => a.title.ar.localeCompare(b.title.ar, 'ar'));

const slides = specimens.map((s) => {
  const media = specimenMedia[s.id];
  const note = noteOf(s.id);
  return {
    slug: s.id,
    ar: s.title.ar,
    en: s.title.en,
    section: s.department,
    kind: s.kind,
    tags: [s.kind, s.department],
    image: media?.src ?? null,
    notes: (note?.recognize?.en ? [note.recognize.en] : s.facts.map((f) => f.en)).filter(Boolean),
    description: s.description.en,
    subtitleAr: s.subtitle.ar,
    subtitleEn: s.subtitle.en,
    notesAr: (note?.recognize?.ar ? [note.recognize.ar] : s.facts.map((f) => f.ar)).filter(Boolean),
    descriptionAr: s.description.ar,
  };
});

// The list stays lean: the app downloads the whole catalogue once for offline study and never reads a
// related row or a credit from it. Both live on the single-slug response only, in a side file the Worker
// merges in, so the list payload does not carry 8 repeated slugs per slide.
const extras = {};
for (const s of specimens) {
  const media = specimenMedia[s.id];
  extras[s.id] = {
    related: (byDepartment.get(s.department) ?? []).filter((x) => x.id !== s.id).slice(0, 8).map((x) => x.id),
    credit: media ? { title: media.title, author: media.author, license: media.license, sourceUrl: media.sourceUrl } : null,
  };
}
writeFileSync(join(outDir, 'specimens.json'), JSON.stringify(slides));
writeFileSync(join(outDir, 'specimen-extras.json'), JSON.stringify(extras));

// The question bank, built exactly the way the site builds it in the browser: the slide's own study
// note as the prompt, and its three closest look-alikes as the wrong answers. The right answer sits at
// index 0 here and the app shuffles it per paper; a slide with no note and no look-alikes is skipped.
for (const lang of ['en', 'ar']) {
  const bank = [];
  for (const s of specimens) {
    const prompt = noteOf(s.id)?.recognize?.[lang] ?? s.description[lang];
    if (!prompt) continue;
    const titles = [...new Set(lookAlikeIds(s.id, lang, 3)
      .map((other) => specimens.find((x) => x.id === other))
      .filter((x) => !!x && x.id !== s.id)
      .map((x) => x.title[lang]))].filter((t) => t !== s.title[lang]).slice(0, 3);
    if (titles.length < 3) continue;
    bank.push({ id: s.id, section: s.department, prompt, options: [s.title[lang], ...titles], right: 0 });
  }
  writeFileSync(join(outDir, `questions-${lang}.json`), JSON.stringify(bank));
}

// The eight departments, with the names the site itself displays, and how many slides each holds.
writeFileSync(join(outDir, 'sections.json'), JSON.stringify(departments.map((d) => ({
  id: d.id, ar: d.label.ar, en: d.label.en, count: departmentCounts[d.id] ?? 0,
}))));

// The 198 plates. A plate's drawing is not a file anywhere on the site: it is assembled by the same
// React component the page renders, so it is rendered to static markup here and stored as the string the
// app draws. Same component, same data, same order as the page: one source of truth, not a copy.
const { diagrams, diagramCategories } = require(join(dataDir, 'data/diagramData.js'));
const { DiagramArtwork } = require(join(dataDir, 'schemas/DiagramArtwork.js'));
const { PreferencesProvider } = require(join(dataDir, 'app/PreferencesContext.js'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

rmSync(join(outDir, 'schemas'), { recursive: true, force: true });
mkdirSync(join(outDir, 'schemas'), { recursive: true });

const schemaSections = diagramCategories.map((c) => ({
  id: c.id, ar: c.title.ar, en: c.title.en,
  count: diagrams.filter((d) => d.category === c.id).length,
}));

const plates = [];
diagrams.forEach((diagram, index) => {
  const html = renderToStaticMarkup(
    React.createElement(PreferencesProvider, null, React.createElement(DiagramArtwork, { diagram })),
  );
  // Keep the <svg> itself: the app draws it, and the wrapper div is only the page's styling hook.
  const start = html.indexOf('<svg');
  const end = html.lastIndexOf('</svg>');
  const svg = start >= 0 && end > start ? html.slice(start, end + 6) : '';
  const plate = {
    id: diagram.id,
    n: index + 1, // the number the page prints on the plate, 1..198 in this same order
    section: diagram.category,
    ar: diagram.title.ar,
    en: diagram.title.en,
    shortAr: diagram.shortTitle.ar,
    shortEn: diagram.shortTitle.en,
    summaryAr: diagram.summary.ar,
    summaryEn: diagram.summary.en,
    disclaimerAr: diagram.disclaimer.ar,
    disclaimerEn: diagram.disclaimer.en,
    svg,
    photo: diagram.photo ? { src: diagram.photo.src, title: diagram.photo.title, author: diagram.photo.author, license: diagram.photo.license, sourceUrl: diagram.photo.sourceUrl } : null,
    structures: diagram.structures.map((s) => ({
      id: s.id, ar: s.name.ar, en: s.name.en, fnAr: s.function.ar, fnEn: s.function.en, noteAr: s.note.ar, noteEn: s.note.en, x: s.x, y: s.y,
    })),
  };
  writeFileSync(join(outDir, 'schemas', `${diagram.id}.json`), JSON.stringify(plate));
  plates.push({
    id: diagram.id, n: plate.n, section: diagram.category,
    ar: plate.ar, en: plate.en, shortAr: plate.shortAr, shortEn: plate.shortEn,
    photo: Boolean(diagram.photo), structures: diagram.structures.length, svgBytes: Buffer.byteLength(svg, 'utf8'),
  });
});
writeFileSync(join(outDir, 'schemas.json'), JSON.stringify({ total: plates.length, sections: schemaSections, plates }));

// The specimen-of-the-day pool, computed with the page's own rule: slides that have a photo, at least one
// fact, and no generic template fact. The page then steps through this pool by day; the Worker does that
// arithmetic so the app and the page can never disagree about today's slide.
const isTemplateFact = (s) => s.facts.some((f) => /single microscope field/i.test(f.en));
const withPhoto = specimens.filter((s) => specimenMedia[s.id]);
const specificFacts = withPhoto.filter((s) => !isTemplateFact(s) && s.facts.length > 0);
const dailyPool = (specificFacts.length >= 20 ? specificFacts : withPhoto).map((s) => s.id);
writeFileSync(join(outDir, 'daily-pool.json'), JSON.stringify(dailyPool));

// A small index for the AI study plan: the id, both titles and one short Arabic note per slide, so the
// Worker can build a plan for a student's weak slides without parsing the full catalogue on every request.
const planIndex = {};
for (const s of specimens) {
  const note = noteOf(s.id);
  const ar = (note?.recognize?.ar ? note.recognize.ar : s.facts.map((f) => f.ar).filter(Boolean).join(' ')).replace(/\s+/g, ' ').trim();
  planIndex[s.id] = { ar: s.title.ar, en: s.title.en, noteAr: ar.slice(0, 150) };
}
writeFileSync(join(outDir, 'plan-index.json'), JSON.stringify(planIndex));

console.log(`api data: ${slides.length} slides, bank built for en and ar, ${plates.length} plates`);
