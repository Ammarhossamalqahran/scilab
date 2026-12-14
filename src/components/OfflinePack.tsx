import { useEffect, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { loadManifest, mb, packSupported, readMeta, removePack, savePack, total, type PackManifest, type PackMeta } from '../lib/offlinePack';

const DEPT_LABELS: Record<string, { en: string; ar: string }> = {
  hematology: { en: 'Blood cells', ar: 'خلايا الدم' }, histology: { en: 'Tissues', ar: 'الأنسجة' }, microbiology: { en: 'Microorganisms', ar: 'كائنات دقيقة' },
  parasitology: { en: 'Parasitology', ar: 'طفيليات' }, botany: { en: 'Plant slides', ar: 'شرائح نباتية' }, 'aquatic-life': { en: 'Freshwater life', ar: 'كائنات المياه العذبة' },
  zoology: { en: 'Zoology', ar: 'علم الحيوان' }, genetics: { en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' },
};

// Optional offline pack. Off until the student taps. Shows the size before downloading, and can be removed.
export function OfflinePack() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [open, setOpen] = useState(false);
  const [manifest, setManifest] = useState<PackManifest | null>(null);
  const [meta, setMeta] = useState<PackMeta | null>(null);
  const [models, setModels] = useState(false);
  const [depts, setDepts] = useState<string[]>([]); // photo departments to save; nothing is ticked until the student ticks it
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
      setManifest(man); setModels(m.models); setDepts(m.depts ?? []);
      if (man.version !== m.version) {
        try { await savePack(man, { models: m.models, depts: m.depts ?? [] }, () => undefined); setMeta(await readMeta()); } catch { /* the older pack still works */ }
      }
    })();
  }, []);

  if (!packSupported()) return null;

  async function toggle() {
    const next = !open; setOpen(next);
    if (next && !manifest) { const man = await loadManifest(); setManifest(man); const m = await readMeta(); if (m) { setModels(m.models); setDepts(m.depts ?? []); } }
  }
  async function save() {
    if (!manifest) return;
    setError(false); setProgress([0, 1]);
    abort.current = new AbortController();
    try {
      await savePack(manifest, { models, depts }, (d, t) => setProgress([d, t]), abort.current.signal);
      setMeta(await readMeta());
    } catch { setError(true); }
    setProgress(null);
  }
  async function remove() { await removePack(); setMeta(null); setProgress(null); }

  const core = manifest ? total(manifest.core) : 0;
  const mod = manifest ? total(manifest.models) : 0;
  const photoDepts = manifest?.photos ? Object.keys(manifest.photos).filter((d) => DEPT_LABELS[d]) : [];
  const photoBytes = manifest ? depts.reduce((a, d) => a + total(manifest.photos?.[d] ?? []), 0) : 0;
  const saved = !!meta;
  const same = !!meta && meta.models === models && [...(meta.depts ?? [])].sort().join() === [...depts].sort().join();
  const toggleDept = (d: string, on: boolean) => setDepts((cur) => on ? [...cur, d] : cur.filter((x) => x !== d));
  return (
    <span className="install-wrap">
      <button type="button" className="quiet-button install-button" onClick={toggle} aria-expanded={open}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="12" width="18" height="8" rx="2" /><path d="M7 12V6a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v6M12 16h.01" /></svg>
        <span className="install-label">{saved ? (ar ? 'محفوظ أوفلاين' : 'Saved offline') : (ar ? 'أوفلاين' : 'Offline')}</span>
        {!online && <span aria-hidden="true"> •</span>}
      </button>
      {open && (
        <span className="install-hint offline-panel" role="status">
          {!online && <strong>{ar ? 'أنت بدون إنترنت دلوقتي. اللي اتحفظ بيشتغل.' : 'You are offline now. Saved pages still work.'}</strong>}
          <span>{ar
            ? 'نزّل التطبيق والملاحظات والرسومات على جهازك عشان تفتحهم من غير إنترنت. صور العينات بتتحفظ بس للأقسام اللي بتختارها تحت، وكمان اللي بتفتحها.'
            : 'Save the app, notes and diagrams on this device to open them without internet. Specimen photos are saved only for the departments you tick below, plus the ones you open.'}</span>
          {manifest && (
            <label className="offline-check">
              <input type="checkbox" checked={models} onChange={(e) => setModels(e.target.checked)} disabled={!!progress} />
              {ar ? `مجسم الجسم 3D (${mb(mod)} ميجا)` : `3D body models (${mb(mod)} MB)`}
            </label>
          )}
          {manifest && photoDepts.map((d) => {
            const files = manifest.photos?.[d] ?? [];
            return (
              <label className="offline-check" key={d}>
                <input type="checkbox" checked={depts.includes(d)} onChange={(e) => toggleDept(d, e.target.checked)} disabled={!!progress} />
                {ar ? `صور ${DEPT_LABELS[d].ar} (${files.length / 2} عينة، ${mb(total(files))} ميجا)` : `${DEPT_LABELS[d].en} photos (${files.length / 2} slides, ${mb(total(files))} MB)`}
              </label>
            );
          })}
          {progress && <span>{ar ? 'بينزّل' : 'Downloading'} {progress[0]}/{progress[1]}</span>}
          {error && <span>{ar ? 'التحميل وقف. جرّب تاني.' : 'Download stopped. Try again.'}</span>}
          {saved && !progress && <span>{ar ? 'الحفظ مفعّل. بيتحدّث لوحده لما ينزل إصدار جديد.' : 'Saved. It updates by itself when a new version is published.'}</span>}
          <span className="offline-actions">
            {!progress && manifest && (!saved || !same) && (
              <button type="button" className="quiet-button" onClick={save}>
                {ar ? `احفظ (${mb(core + (models ? mod : 0) + photoBytes)} ميجا)` : `Save (${mb(core + (models ? mod : 0) + photoBytes)} MB)`}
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
