// Checks that every label definition in src/data/slideLabels.ts appears word for word in the introduction of its Wikipedia article.
// Usage: node scripts/verify-slide-labels.mjs            (fetches the live articles, paced)
//        node scripts/verify-slide-labels.mjs --dir DIR  (reads DIR/<Page>.txt saved plain-text extracts instead)
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/data/slideLabels.ts', import.meta.url), 'utf8');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const dirArg = process.argv.indexOf('--dir');
const dir = dirArg > 0 ? process.argv[dirArg + 1] : null;
const cache = {};
async function extract(page) {
  if (cache[page] !== undefined) return cache[page];
  if (dir) return (cache[page] = fs.readFileSync(`${dir}/${page}.txt`, 'utf8'));
  await new Promise((r) => setTimeout(r, 2000));
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(page)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'SciLabResearch/1.0 (educational; github.com/Ammarhossamalqahran/scilab)' } });
  const j = await r.json(); return (cache[page] = Object.values(j.query.pages)[0].extract || '');
}
let bad = 0, checked = 0;
for (const m of src.matchAll(/page: '((?:[^'\\]|\\.)*)', label: '(?:[^'\\]|\\.)*', definition: '((?:[^'\\]|\\.)*)'/g)) {
  const page = m[1]; const def = m[2].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
  checked++;
  if (!norm(await extract(page)).includes(norm(def))) { bad++; console.log('NOT FOUND in', page, '->', def); }
}
console.log(`checked ${checked} definitions, ${bad} not found`);
process.exit(bad ? 1 : 0);
