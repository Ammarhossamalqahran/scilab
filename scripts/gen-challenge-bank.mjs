// Builds the Challenge question bank: one JSON file the Worker reads and the client never sees.
// Everything here comes from the site's own data modules, exactly like scripts/gen-api.mjs:
//   - a slide question is the slide's own Arabic study note ("how you recognise it") with four slide
//     names to choose from: the right one and the three closest look-alikes the site already computes;
//   - a plate question is one numbered structure on one of the 198 plates, with four structure names
//     from that same plate. The drawing itself is served by /api/schemas/{id}; only the pin number
//     travels with the question, so the response can never name the structure before it is answered.
// The right answer's position is shuffled with a seed derived from the question id, so a rebuild puts
// it in the same place and a player cannot learn "it is always the first option".
import { writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const outDir = 'public/api';
mkdirSync(outDir, { recursive: true });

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
  'src/data/diagramData.ts',
  'src/lib/lookAlikes.ts',
  '--outDir', dataDir,
  '--jsx', 'react-jsx',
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
const { diagrams } = require(join(dataDir, 'data/diagramData.js'));

const noteOf = (id) => clinicalNotes[id] ?? plantNotes[id] ?? animalNotes[id];

// Small deterministic PRNG (mulberry32) seeded from the question id: stable across builds, and it
// spreads the right answer over all four positions instead of leaving it first.
function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffledWithAnswer(options, answerIndex, seed) {
  const rand = rng(seed);
  const items = options.map((text, i) => ({ text, right: i === answerIndex }));
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return { options: items.map((x) => x.text), answer: items.findIndex((x) => x.right) };
}

const norm = (s) => s.replace(/[\u064B-\u0652]/g, '').replace(/\s+/g, ' ').trim();
// A slide's photo lives at /specimens/<slug>.webp, and the slug spells out the answer. The API serves
// the same bytes from an opaque alias instead (see worker/challenge.ts), so the URL a student could
// read never names the slide. The alias is a hash of the question id: stable across rebuilds, so the
// app can cache the picture between rounds.
const imgAlias = (id) => hash(`img:${id}`).toString(16).padStart(8, '0') + hash(`img2:${id}`).toString(16).padStart(8, '0');

// ── Slide questions ────────────────────────────────────────────────────────────────────────────────
// The prompt is the slide's own note; a note that already names the slide is not a question, so it is
// skipped rather than giving the answer away in the question text.
const slideQuestions = [];
for (const s of specimens) {
  const media = specimenMedia[s.id];
  if (!media) continue;
  const note = noteOf(s.id);
  const prompt = norm(note?.recognize?.ar ?? s.description.ar ?? '');
  const title = norm(s.title.ar);
  if (!prompt || !title) continue;
  if (prompt.includes(title)) continue;
  const others = [...new Set(lookAlikeIds(s.id, 'ar', 8)
    .map((id) => specimens.find((x) => x.id === id))
    .filter((x) => !!x && x.id !== s.id && specimenMedia[x.id])
    .map((x) => norm(x.title.ar)))].filter((t) => t && t !== title).slice(0, 3);
  if (others.length < 3) continue;
  const { options, answer } = shuffledWithAnswer([title, ...others], 0, hash(`s:${s.id}`));
  slideQuestions.push({
    id: `s:${s.id}`, type: 'slide', section: s.department,
    prompt, image: media.src, imageAlias: imgAlias(`s:${s.id}`), options, answer,
  });
}

// ── Plate questions ───────────────────────────────────────────────────────────────────────────────
// One question per numbered structure. The wrong answers are the other structures on the same plate
// (same organ, same drawing), which is what makes them plausible; a plate with fewer than four
// structures borrows from other plates in the same category. A structure whose name appears twice on
// one plate is skipped: two pins would have the same right answer and one of them would look wrong.
const plateQuestions = [];
const byCategory = new Map();
for (const d of diagrams) {
  if (!byCategory.has(d.category)) byCategory.set(d.category, []);
  byCategory.get(d.category).push(d);
}
const tokens = (s) => new Set(norm(s).split(/[\s،,./·()]+/).filter((w) => w.length > 2));
const overlap = (a, b) => { const A = tokens(a); const B = tokens(b); let n = 0; for (const w of A) if (B.has(w)) n++; return n; };
for (const d of diagrams) {
  const names = d.structures.map((s) => norm(s.name.ar));
  const dupNames = new Set(names.filter((n, i) => names.indexOf(n) !== i));
  const pool = [...new Set(d.structures.map((s) => norm(s.name.ar)))];
  // Neighbouring plates in the same category, the closest title first, so a two-label plate borrows
  // from the plates a student would confuse it with rather than from the first one in the category.
  const neighbours = (byCategory.get(d.category) ?? [])
    .filter((other) => other.id !== d.id)
    .map((other) => ({ other, near: overlap(d.title.ar, other.title.ar) }))
    .sort((a, b) => b.near - a.near || a.other.id.localeCompare(b.other.id));
  const categoryPool = [];
  for (const { other } of neighbours) {
    for (const s of other.structures) {
      const n = norm(s.name.ar);
      if (n && !pool.includes(n) && !categoryPool.includes(n)) categoryPool.push(n);
    }
  }
  d.structures.forEach((structure, index) => {
    const name = norm(structure.name.ar);
    if (!name || dupNames.has(name)) return;
    const local = pool.filter((n) => n !== name);
    const wrong = [...local];
    // Same plate first, then the closest plates in the same category. Which of the borrowed names a
    // question takes is seeded from its own id, so two questions on similar plates do not end up with
    // the same three wrong answers.
    if (wrong.length < 3 && categoryPool.length > 3) {
      const rand = rng(hash(`d:${d.id}:${structure.id}`));
      const offset = Math.floor(rand() * categoryPool.length);
      const rotated = [...categoryPool.slice(offset), ...categoryPool.slice(0, offset)];
      for (const n of rotated) { if (wrong.length >= 3) break; if (!wrong.includes(n)) wrong.push(n); }
    }
    if (wrong.length < 3) return;
    const picked = wrong.slice(0, 3);
    const { options, answer } = shuffledWithAnswer([name, ...picked], 0, hash(`p:${d.id}:${structure.id}`));
    plateQuestions.push({
      id: `p:${d.id}:${structure.id}`, type: 'plate', section: d.category,
      plate: d.id, plateAr: d.shortTitle?.ar ?? d.title.ar, pin: index + 1,
      pinX: structure.x, pinY: structure.y, options, answer,
    });
  });
}

const questions = [...slideQuestions, ...plateQuestions];
const bank = {
  v: 1,
  builtAt: new Date().toISOString(),
  counts: {
    total: questions.length,
    slide: slideQuestions.length,
    plate: plateQuestions.length,
    slidePlates: new Set(plateQuestions.map((q) => q.plate)).size,
  },
  bySection: questions.reduce((acc, q) => { acc[q.section] = (acc[q.section] ?? 0) + 1; return acc; }, {}),
  questions,
};
writeFileSync(join(outDir, 'challenge-bank.json'), JSON.stringify(bank));
console.log(`challenge bank: ${questions.length} questions (${slideQuestions.length} slide, ${plateQuestions.length} plate)`);
console.log('by section:', JSON.stringify(bank.bySection));
