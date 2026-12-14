import { useEffect, useMemo, useRef, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { departmentLabel, totalSlides } from '../data/departments';

// A slide chooser for the exam room. The old pickers were native selects holding all 1,364 slides,
// which is unusable on a phone and put every department in one list. This one searches by name and
// opens on the department of the slide you are already looking at, with every department one tap away.

type Props = {
  value: string;
  onChange: (id: string) => void;
  label: string;
  // Department the picker opens on. Defaults to the department of the current slide.
  scope?: DepartmentId;
};

const PAGE = 60;

function normalize(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .toLowerCase()
    .trim();
}

function thumbSrc(src?: string) {
  return src ? src.replace('/specimens/', '/specimens/thumbs/') : src;
}

export function SlidePicker({ value, onChange, label, scope }: Props) {
  const { locale } = usePreferences();
  const lang = locale;
  const ar = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [allDepartments, setAllDepartments] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const input = useRef<HTMLInputElement>(null);

  const current = specimens.find((sample) => sample.id === value);
  const activeScope = scope ?? current?.department;
  const scoped = useMemo(() => {
    const pool = allDepartments || !activeScope ? specimens : specimens.filter((sample) => sample.department === activeScope);
    const q = normalize(query);
    const matched = q
      ? pool.filter((sample) => normalize([sample.title[lang], sample.subtitle[lang], sample.id.replace(/-/g, ' '), departmentLabel(sample.department, lang)].join(' ')).includes(q))
      : pool;
    return [...matched].sort((a, b) => a.title[lang].localeCompare(b.title[lang], lang));
  }, [activeScope, allDepartments, lang, query]);

  useEffect(() => { setShown(PAGE); }, [query, allDepartments, activeScope]);
  useEffect(() => {
    if (!open) return;
    const focus = window.setTimeout(() => input.current?.focus(), 30);
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(focus); window.removeEventListener('keydown', onKey); };
  }, [open]);

  function pick(id: string) {
    onChange(id);
    setOpen(false);
    setQuery('');
  }

  return (
    <>
      <button type="button" className="slide-picker-trigger" onClick={() => setOpen(true)} aria-haspopup="dialog">
        <span className="slide-picker-value">
          <b>{current ? current.title[lang] : ar ? 'اختار شريحة' : 'Choose a slide'}</b>
          <small>{current ? departmentLabel(current.department, lang) : ''}</small>
        </span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 10 5 5 5-5" /></svg>
      </button>

      {open && (
        <div className="slide-picker-backdrop" role="dialog" aria-modal="true" aria-label={label} onClick={(event) => { if (event.target === event.currentTarget) setOpen(false); }}>
          <div className="slide-picker-card">
            <div className="slide-picker-head">
              <b>{label}</b>
              <button type="button" className="quiet-button slide-picker-close" onClick={() => setOpen(false)} aria-label={ar ? 'إغلاق' : 'Close'}>×</button>
            </div>
            <input
              ref={input}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={ar ? 'ابحث باسم الشريحة…' : 'Search slides by name…'}
              aria-label={ar ? 'ابحث باسم الشريحة' : 'Search slides by name'}
              autoComplete="off"
            />
            <div className="slide-picker-scope" role="group" aria-label={ar ? 'نطاق البحث' : 'Search scope'}>
              <button type="button" className={allDepartments ? '' : 'is-selected'} aria-pressed={!allDepartments} onClick={() => setAllDepartments(false)}>
                {departmentLabel(activeScope, lang)} <b>{activeScope ? specimens.filter((sample) => sample.department === activeScope).length : totalSlides}</b>
              </button>
              <button type="button" className={allDepartments ? 'is-selected' : ''} aria-pressed={allDepartments} onClick={() => setAllDepartments(true)}>
                {ar ? 'كل الأقسام' : 'All departments'} <b>{totalSlides}</b>
              </button>
            </div>
            <p className="slide-picker-count" role="status" aria-live="polite">
              {ar ? `${scoped.length} شريحة` : `${scoped.length} slides`}
            </p>
            {scoped.length === 0 ? (
              <p className="slide-picker-empty">{ar ? 'مفيش شريحة بالاسم ده.' : 'No slide matches that name.'}</p>
            ) : (
              <ul className="slide-picker-list">
                {scoped.slice(0, shown).map((sample) => (
                  <li key={sample.id}>
                    <button type="button" className={sample.id === value ? 'is-selected' : ''} aria-pressed={sample.id === value} onClick={() => pick(sample.id)}>
                      <img src={thumbSrc(specimenMedia[sample.id]?.src)} alt="" width="46" height="40" loading="lazy" decoding="async" />
                      <span><b>{sample.title[lang]}</b><small>{allDepartments ? `${departmentLabel(sample.department, lang)} · ` : ''}{sample.subtitle[lang]}</small></span>
                      {sample.id === value && <i aria-hidden="true">✓</i>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {shown < scoped.length && (
              <button type="button" className="slide-picker-more" onClick={() => setShown((n) => n + PAGE)}>
                {ar ? `اعرض المزيد (${scoped.length - shown} باقي)` : `Show more (${scoped.length - shown} left)`}
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
}
