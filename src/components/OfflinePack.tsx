import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { loadManifest, mb, packSupported, readMeta, removePack, savePack, total, type PackManifest, type PackMeta } from '../lib/offlinePack';

// Optional offline pack. Off until the student taps. Shows the size before downloading, and can be removed.
export function OfflinePack() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<PackManifest | null>(null);
  const [meta, setMeta] = useState<PackMeta | null>(null);
  const [models, setModels] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [error, setError] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const up = () => setOnline(true); const down = () => setOnline(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);

  // If the student already saved the pack, bring it up to date quietly when a newer version is published.
  useEffect(() => {
    if (!packSupported()) return;
    void (async () => {
      const m = await readMeta();
      setMeta(m);
      if (!m || !navigator.onLine) return;
      const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
      if (conn?.saveData) return;
      const man = await loadManifest();
      if (!man) return;
      setManifest(man); setModels(m.models);
      if (man.version !== m.version) {
        try { await savePack(man, m.models, () => undefined); setMeta(await readMeta()); } catch { /* the older pack still works */ }
      }
    })();
  }, []);

  if (!packSupported()) return null;

  async function toggle() {
    const next = !open; setOpen(next);
    if (next && !manifest) setManifest(await loadManifest());
  }
  async function save() {
    if (!manifest) return;
    setError(false); setProgress([0, 1]);
    abort.current = new AbortController();
    try {
      await savePack(manifest, models, (d, t) => setProgress([d, t]), abort.current.signal);
      setMeta(await readMeta());
    } catch { setError(true); }
    setProgress(null);
  }
  async function remove() { await removePack(); setMeta(null); setProgress(null); }

  const core = manifest ? total(manifest.core) : 0;
  const mod = manifest ? total(manifest.models) : 0;
  const saved = !!meta;
  return (
    <span className="install-wrap">
      <button type="button" className="quiet-button install-button" onClick={toggle} aria-expanded={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v10m0 0 4-4m-4 4-4-4M5 19h14" /></svg>
        {saved ? (ar ? 'محفوظ أوفلاين' : 'Saved offline') : (ar ? 'أوفلاين' : 'Offline')}
        {!online && <span aria-hidden="true"> •</span>}
      </button>
      {open && (
        <span className="install-hint offline-panel" role="status">
          {!online && <strong>{ar ? 'أنت بدون إنترنت دلوقتي. اللي اتحفظ بيشتغل.' : 'You are offline now. Saved pages still work.'}</strong>}
          <span>{ar
            ? 'نزّل التطبيق والملاحظات والرسومات على جهازك عشان تفتحهم من غير إنترنت. صور العينات بتتحفظ بس اللي بتفتحها.'
            : 'Save the app, notes and diagrams on this device to open them without internet. Specimen photos are only saved for the ones you open.'}</span>
          {manifest && (
            <label className="offline-check">
              <input type="checkbox" checked={models} onChange={(e) => setModels(e.target.checked)} disabled={!!progress} />
              {ar ? `مجسم الجسم 3D (${mb(mod)} ميجا)` : `3D body models (${mb(mod)} MB)`}
            </label>
          )}
          {progress && <span>{ar ? 'بينزّل' : 'Downloading'} {progress[0]}/{progress[1]}</span>}
          {error && <span>{ar ? 'التحميل وقف. جرّب تاني.' : 'Download stopped. Try again.'}</span>}
          {saved && !progress && <span>{ar ? 'الحفظ مفعّل. بيتحدّث لوحده لما ينزل إصدار جديد.' : 'Saved. It updates by itself when a new version is published.'}</span>}
          <span className="offline-actions">
            {!progress && manifest && (!saved || meta?.models !== models) && (
              <button type="button" className="quiet-button" onClick={save}>
                {ar ? `احفظ (${mb(core + (models ? mod : 0))} ميجا)` : `Save (${mb(core + (models ? mod : 0))} MB)`}
              </button>
            )}
            {progress && <button type="button" className="quiet-button" onClick={() => abort.current?.abort()}>{ar ? 'إلغاء' : 'Cancel'}</button>}
            {saved && !progress && <button type="button" className="quiet-button" onClick={remove}>{ar ? 'امسح المحفوظ' : 'Remove saved copy'}</button>}
          </span>
        </span>
      )}
    </span>
  );
}
