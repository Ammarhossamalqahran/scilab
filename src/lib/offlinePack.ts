// Optional "save for offline" pack. Nothing is downloaded or stored until the student taps the button.
// Files go into the browser's Cache Storage (name scilab-pack); "Remove" deletes it.
export type PackFile = { url: string; size: number };
export type PackManifest = { version: string; core: PackFile[]; models: PackFile[]; photos?: Record<string, PackFile[]> };
export type PackChoice = { models: boolean; depts: string[] };
const NAME = 'scilab-pack';
const META = '/__pack-meta';
export type PackMeta = { version: string; models: boolean; depts?: string[] };

export const packSupported = () => 'caches' in window && 'serviceWorker' in navigator && import.meta.env.PROD;

export async function loadManifest(): Promise<PackManifest | null> {
  try {
    const res = await fetch(`/offline-manifest.json?__v=${Date.now()}`, { cache: 'no-store' });
    return res.ok ? (await res.json()) as PackManifest : null;
  } catch { return null; }
}

export async function readMeta(): Promise<PackMeta | null> {
  try {
    if (!(await caches.has(NAME))) return null;
    const hit = await (await caches.open(NAME)).match(META);
    return hit ? (await hit.json()) as PackMeta : null;
  } catch { return null; }
}

export async function removePack() { await caches.delete(NAME); }

// Downloads the files that are not already saved, deletes the ones the current version no longer lists.
// The meta entry is written last, so an interrupted download is never reported as complete.
// Only what the student ticked is downloaded: core, plus the 3D models and the photo departments chosen.
export async function savePack(m: PackManifest, choice: PackChoice, onProgress: (done: number, total: number) => void, signal?: AbortSignal) {
  const files = [...m.core, ...(choice.models ? m.models : []), ...choice.depts.flatMap((d) => m.photos?.[d] ?? [])];
  const cache = await caches.open(NAME);
  const want = new Set(files.map((f) => f.url));
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (p !== META && !want.has(p)) await cache.delete(req);
  }
  const todo: PackFile[] = [];
  for (const f of files) if (!(await cache.match(f.url))) todo.push(f);
  let done = files.length - todo.length;
  onProgress(done, files.length);
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      if (signal?.aborted) return;
      const f = todo[next++];
      const res = await fetch(f.url, { cache: 'reload', signal });
      if (!res.ok) throw new Error(`download_failed:${f.url}`);
      await cache.put(f.url, res);
      onProgress(++done, files.length);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (signal?.aborted) throw new Error('aborted');
  await cache.put(META, new Response(JSON.stringify({ version: m.version, models: choice.models, depts: choice.depts } satisfies PackMeta)));
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
}

export const mb = (bytes: number) => (bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0);
export const total = (fs: PackFile[]) => fs.reduce((a, f) => a + f.size, 0);
