// After the build: list the files an optional "save for offline" pack downloads.
// core = app code, notes, diagrams. models = the 3D body files. photos = specimen photos (full image + thumbnail), one list per department,
// so a student picks exactly which departments to save. Photos the student opens anyway are still saved by the service worker.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
const entry = (f) => ({ url: f.slice('dist'.length), size: statSync(f).size });
// dist/schemas also holds one prerendered HTML page per diagram (for search engines); the app does
// not need those pages offline, only the artwork, so they stay out of the pack.
const core = [...walk('dist/assets'), ...walk('dist/notes'), ...walk('dist/schemas').filter((f) => !f.endsWith('/index.html'))].map(entry);
for (const f of ['/', '/index.html', '/favicon.svg', '/scilab-logo.svg', '/icon-192.png', '/manifest.webmanifest', '/theme-init.js']) {
  const p = f === '/' ? 'dist/index.html' : `dist${f}`;
  core.push({ url: f, size: statSync(p).size });
}
const models = walk('dist/models').filter((f) => !f.endsWith('.txt')).map(entry);
// department of each slide: read from the data file (id and department sit on the same line)
const dataSrc = readFileSync('src/data/scientificData.ts', 'utf8');
const deptOf = new Map([...dataSrc.matchAll(/id:\s*['"]([^'"]+)['"],\s*department:\s*'([a-z-]+)'/g)].map((m) => [m[1], m[2]]));
const mediaSrc = readFileSync('src/data/specimenMedia.ts', 'utf8');
const photos = {};
for (const m of mediaSrc.matchAll(/['"]?([a-z0-9-]+)['"]?:\s*\{\s*src:\s*['"](\/specimens\/[^'"]+)['"]/g)) {
  const d = deptOf.get(m[1]); if (!d) continue;
  const thumb = m[2].replace('/specimens/', '/specimens/thumbs/');
  for (const u of [m[2], thumb]) { try { (photos[d] ??= []).push({ url: u, size: statSync(`dist${u}`).size }); } catch { /* missing file: skipped */ } }
}
const counted = Object.values(photos).reduce((a, f) => a + f.length / 2, 0);
if (counted !== deptOf.size) console.warn(`offline manifest WARNING: ${deptOf.size} slides in the data, ${counted} with a photo in the department lists`);
const all = [...core, ...models, ...Object.values(photos).flat()];
const version = createHash('sha1').update(all.map((e) => e.url + e.size).join('|')).digest('hex').slice(0, 10);
writeFileSync('dist/offline-manifest.json', JSON.stringify({ version, core, models, photos }));
console.log('offline manifest:', core.length, 'core files,', models.length, 'model files,', Object.entries(photos).map(([d, f]) => `${d} ${f.length / 2}`).join(', '), 'photo slides, version', version);
