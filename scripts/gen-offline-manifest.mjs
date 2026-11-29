// After the build: list the files an optional "save for offline" pack downloads.
// core = app code, notes, diagrams. models = the 3D body files. Specimen photos are NOT in the pack (about 110 MB);
// the service worker saves the ones a student opens.
import { readdirSync, statSync, writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]);
const entry = (f) => ({ url: f.slice('dist'.length), size: statSync(f).size });
const core = [...walk('dist/assets'), ...walk('dist/notes'), ...walk('dist/schemas')].map(entry);
for (const f of ['/', '/index.html', '/favicon.svg', '/scilab-logo.svg', '/icon-192.png', '/manifest.webmanifest', '/theme-init.js']) {
  const p = f === '/' ? 'dist/index.html' : `dist${f}`;
  core.push({ url: f, size: statSync(p).size });
}
const models = walk('dist/models').filter((f) => !f.endsWith('.txt')).map(entry);
const all = [...core, ...models];
const version = createHash('sha1').update(all.map((e) => e.url + e.size).join('|')).digest('hex').slice(0, 10);
writeFileSync('dist/offline-manifest.json', JSON.stringify({ version, core, models }));
console.log('offline manifest:', core.length, 'core files,', models.length, 'model files, version', version);
