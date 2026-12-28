// Builds public/api/daily-deck.json: the daily slide deck the Android app reads.
//
// A day's slide is one specimen case (photo, four Arabic titles, the site's own recognition note and
// clinical point) plus one labelled-schema structure to look at. Both rotations are fixed at build
// time from the site's own data modules, so the deck and the site can never disagree about a slide,
// and no day repeats a specimen until the whole cycle has been used.
//
// Nothing here invents content: every Arabic sentence is copied from the data modules the site
// imports (src/data/*), and a slide is left out when the source data has no note for it.
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const outDir = 'public/api';
mkdirSync(outDir, { recursive: true });

const dataDir = join(process.cwd(), '.daily-build');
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
  'src/data/diagramData.ts',
  '--outDir', dataDir,
  '--module', 'commonjs',
  '--moduleResolution', 'node',
  '--target', 'es2022',
  '--skipLibCheck',
  '--esModuleInterop',
], { stdio: 'inherit' });
writeFileSync(join(dataDir, 'package.json'), '{"type":"commonjs"}');

const require = createRequire(import.meta.url);
const { specimens } = require(join(dataDir, 'data/scientificData.js'));
const { specimenMedia } = require(join(dataDir, 'data/specimenMedia.js'));
const { clinicalNotes } = require(join(dataDir, 'data/clinicalNotes.js'));
const { plantNotes } = require(join(dataDir, 'data/plantNotes.js'));
const { animalNotes } = require(join(dataDir, 'data/animalNotes.js'));
const { lookAlikeIds } = require(join(dataDir, 'lib/lookAlikes.js'));
const { departments } = require(join(dataDir, 'data/departments.js'));
const { diagrams } = require(join(dataDir, 'data/diagramData.js'));

const noteOf = (id) => clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id];

// The cycle starts on the day the first build of this deck was made. Every day after that steps one
// place forward, so a date always maps to the same slide, on the server and in the app.
const EPOCH = '2026-12-29';

// Deterministic shuffle: the same data always produces the same order, so a rebuild does not
// reshuffle what students have already seen.
function mulberry32(seed) {
  return function next() {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffled(list, seed) {
  const rand = mulberry32(seed);
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
const hash = (text) => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

// --- The specimen cases -------------------------------------------------------------------------
// A case needs three things to be a fair question: a photograph, the site's own recognition note in
// Arabic (the reveal), and three other slides that look close enough to be plausible wrong answers.
// A slide missing any of them is left out rather than padded with a guess.
const eligible = [];
for (const specimen of specimens) {
  const media = specimenMedia[specimen.id];
  const note = noteOf(specimen.id);
  if (!media || !note?.recognize?.ar) continue;
  const others = lookAlikeIds(specimen.id, 'ar', 3)
    .map((id) => specimens.find((s) => s.id === id))
    .filter((s) => !!s && s.id !== specimen.id);
  const seen = new Set([specimen.title.ar]);
  const distractors = [];
  for (const other of others) {
    if (seen.has(other.title.ar)) continue;
    seen.add(other.title.ar);
    distractors.push(other);
    if (distractors.length === 3) break;
  }
  if (distractors.length < 3) continue;
  eligible.push({ specimen, media, note, distractors });
}

// Deal the cases out by department so two mornings in a row are not the same subject, then shuffle
// inside each department. The deal order is itself shuffled so the departments are not in a fixed
// cycle either.
const byDepartment = new Map();
for (const entry of eligible) {
  const list = byDepartment.get(entry.specimen.department) ?? [];
  list.push(entry);
  byDepartment.set(entry.specimen.department, list);
}
const departmentOrder = shuffled([...byDepartment.keys()], 0x5c1ab);
const dealt = [];
const piles = departmentOrder.map((id) => shuffled(byDepartment.get(id), hash(id)));
let took = true;
while (took) {
  took = false;
  for (const pile of piles) {
    const next = pile.shift();
    if (next) { dealt.push(next); took = true; }
  }
}

const sectionLabel = Object.fromEntries(departments.map((d) => [d.id, { ar: d.label.ar, en: d.label.en }]));

const slides = dealt.map((entry, index) => {
  const { specimen, media, note, distractors } = entry;
  // The four titles are ordered by a hash of the slug, so the right answer is not always in the
  // same place, and the order is the same on every build.
  const options = shuffled([
    { slug: specimen.id, ar: specimen.title.ar, en: specimen.title.en, right: true },
    ...distractors.map((s) => ({ slug: s.id, ar: s.title.ar, en: s.title.en, right: false })),
  ], hash(`options:${specimen.id}`));
  return {
    n: index + 1,
    slug: specimen.id,
    image: media.src,
    // The same photo at card size (about 3 KB against 48 KB), so a day's card opens instantly and a
    // month of slides fits in a few megabytes of app storage.
    thumb: media.src.replace('/specimens/', '/specimens/thumbs/'),
    section: specimen.department,
    kind: specimen.kind,
    options,
    answer: options.findIndex((o) => o.right),
    reveal: {
      titleAr: specimen.title.ar,
      titleEn: specimen.title.en,
      recognizeAr: note.recognize.ar,
      recognizeEn: note.recognize.en ?? null,
      clinicalAr: note.clinical?.ar ?? null,
      clinicalEn: note.clinical?.en ?? null,
      source: note.source ? { title: note.source.title, url: note.source.url } : null,
    },
  };
});

// --- The labelled-schema structure of the day ----------------------------------------------------
// Every pin on every plate, in plate order, one per day. A structure with no Arabic name or no
// Arabic function is skipped, because the card is meant to be readable on its own.
const structures = [];
diagrams.forEach((diagram, index) => {
  for (const structure of diagram.structures) {
    if (!structure.name?.ar || !structure.function?.ar) continue;
    structures.push({
      plate: diagram.id,
      plateN: index + 1,
      plateAr: diagram.title.ar,
      plateEn: diagram.title.en,
      section: diagram.category,
      id: structure.id,
      ar: structure.name.ar,
      en: structure.name.en,
      fnAr: structure.function.ar,
      fnEn: structure.function.en ?? null,
      x: structure.x,
      y: structure.y,
    });
  }
});
const structureOrder = shuffled(structures, 0x9a17c3);

const deck = {
  version: 1,
  epoch: EPOCH,
  epochDay: Math.floor(Date.parse(`${EPOCH}T00:00:00Z`) / 86400000),
  cycle: slides.length,
  structureCycle: structureOrder.length,
  sections: sectionLabel,
  slides,
  structures: structureOrder,
};

writeFileSync(join(outDir, 'daily-deck.json'), JSON.stringify(deck));
rmSync(dataDir, { recursive: true, force: true });
console.log(`daily deck: ${slides.length} specimen cases, ${structureOrder.length} schema structures, epoch ${EPOCH}`);
