// One record for the app: the version the page prints, the version /api/app/version returns, and the file at
// the stable download URL all come from here. The size and the sha256 are read from the file itself on every
// build, so a swap can never leave the page describing a different file than the one being served.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';

const meta = JSON.parse(readFileSync('app-release.json', 'utf8'));
const outDir = 'public/app';
mkdirSync(outDir, { recursive: true });

const record = {
  versionCode: Number(meta.versionCode),
  versionName: String(meta.versionName),
  minAndroid: Number(meta.minAndroid ?? 0),
  publishedAt: String(meta.publishedAt),
  notesAr: String(meta.notesAr ?? ''),
  url: '/app/mijharak.apk',
  published: false,
  sha256: null,
  size: null,
};

if (existsSync(meta.file)) {
  const bytes = readFileSync(meta.file);
  record.sha256 = createHash('sha256').update(bytes).digest('hex');
  record.size = statSync(meta.file).size;
  record.published = true;
}

writeFileSync(`${outDir}/version.json`, JSON.stringify(record));
console.log(`app release: ${record.versionName} (${record.versionCode}) published=${record.published} size=${record.size ?? '-'} sha256=${record.sha256 ?? '-'}`);
