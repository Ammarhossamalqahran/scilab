// Checks that every English sentence in src/data/wikiNotes.ts appears word for word in the introduction of its Wikipedia article.
// Usage: node scripts/verify-wiki-notes.mjs            (fetches the live articles, paced to stay under the API rate limit)
//        node scripts/verify-wiki-notes.mjs --dir DIR  (reads DIR/<Page>.json saved extracts instead)
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../src/data/wikiNotes.ts', import.meta.url), 'utf8');
const norm = (s) => s.replace(/\s+/g, ' ').trim();
const dirArg = process.argv.indexOf('--dir');
const dir = dirArg > 0 ? process.argv[dirArg + 1] : null;
const entries = src.split('{ ids: [').slice(1);
let bad = 0, checked = 0;
const cache = {};
async function extract(page) {
  if (cache[page]) return cache[page];
  if (dir) return (cache[page] = JSON.parse(fs.readFileSync(`${dir}/${page}.json`, 'utf8')));
  await new Promise((r) => setTimeout(r, 1500));
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(page)}`;
  const r = await fetch(url, { headers: { 'User-Agent': 'SciLabResearch/1.0 (educational; github.com/Ammarhossamalqahran/scilab)' } });
  const j = await r.json(); return (cache[page] = Object.values(j.query.pages)[0].extract || '');
}
for (const body of entries) {
  const page = body.match(/wp\('([^']+)'/)[1];
  const text = norm(typeof (await extract(page)) === 'string' ? await extract(page) : '');
  for (const m of body.matchAll(/en: '((?:[^'\\]|\\.)*)'/g)) {
    const en = m[1].replace(/\\'/g, "'");
    if (/^(Size|Feeding|Use|Where it lives|Behaviour|Ecology|The name|Composition|On a plate|Hosts|Pattern|Colours|Stain|Use|Types|Sources|Function|Tissue|Origin|Features|Layers|Where|Material|Structure)/.test(en) && en.endsWith(': ')) continue; // labels
    for (const s of en.split(/(?<=[.])\s+(?=[A-Z])/)) { checked++; if (!text.includes(norm(s))) { bad++; console.log('NOT FOUND in', page, '->', s); } }
  }
}
console.log(`checked ${checked} sentences, ${bad} not found`);
process.exit(bad ? 1 : 0);
