// Writes one small JSON file per slide that has a sourced note, to public/notes/<id>.json, so the Worker can read a
// slide's note without loading the whole app data. Run before the build. The files are generated, not committed.
import { createServer } from 'vite';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';

const server = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true, include: [] } });
try {
  const { specimens } = await server.ssrLoadModule('/src/data/scientificData.ts');
  const { clinicalNotes } = await server.ssrLoadModule('/src/data/clinicalNotes.ts');
  const { plantNotes } = await server.ssrLoadModule('/src/data/plantNotes.ts');
  const { animalNotes } = await server.ssrLoadModule('/src/data/animalNotes.ts');
  rmSync('public/notes', { recursive: true, force: true });
  mkdirSync('public/notes', { recursive: true });
  let n = 0;
  for (const s of specimens) {
    const note = clinicalNotes[s.id] ?? plantNotes[s.id] ?? animalNotes[s.id];
    if (!note) continue;
    const { recognize, function: fn, clinical, compare, source } = note;
    writeFileSync(`public/notes/${s.id}.json`, JSON.stringify({ title: s.title, recognize, function: fn, clinical, compare, source }));
    n++;
  }
  console.log(`gen-notes: wrote ${n} note files`);
} finally {
  await server.close();
}
