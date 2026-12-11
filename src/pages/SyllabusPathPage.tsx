import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens, type DepartmentId } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { subcategoryOptions, inSubcategory } from '../data/subcategories';

// A study path for one subject: the site's own units, ordered, split over seven days before the
// practical. The units come from the slide titles, not from any official syllabus, and the page
// says so. The term is only a label the student puts on their own plan.
const departments: { id: DepartmentId; label: { en: string; ar: string } }[] = [
  { id: 'histology', label: { en: 'Tissues', ar: 'الأنسجة' } },
  { id: 'hematology', label: { en: 'Blood cells', ar: 'خلايا الدم' } },
  { id: 'microbiology', label: { en: 'Microorganisms', ar: 'كائنات دقيقة' } },
  { id: 'parasitology', label: { en: 'Parasitology', ar: 'طفيليات' } },
  { id: 'botany', label: { en: 'Plant slides', ar: 'شرائح نباتية' } },
  { id: 'aquatic-life', label: { en: 'Freshwater life', ar: 'كائنات المياه العذبة' } },
  { id: 'zoology', label: { en: 'Zoology', ar: 'علم الحيوان' } },
  { id: 'genetics', label: { en: 'Cell division & genetics', ar: 'الانقسام الخلوي والوراثة' } },
];
const DAYS = 7;
const STORAGE = 'scilab-syllabus-path';

type Saved = { subject: DepartmentId; unit: string; term: 'first' | 'second'; done: number[] };

function readSaved(): Partial<Saved> {
  try {
    const raw = window.localStorage.getItem(STORAGE);
    return raw ? (JSON.parse(raw) as Partial<Saved>) : {};
  } catch { return {}; }
}

export function SyllabusPathPage() {
  const { locale: lang } = usePreferences();
  const ar = lang === 'ar';
  const saved = useMemo(readSaved, []);
  const [subject, setSubject] = useState<DepartmentId>(saved.subject ?? 'histology');
  const [unit, setUnit] = useState<string>(saved.unit ?? 'all');
  const [term, setTerm] = useState<'first' | 'second'>(saved.term ?? 'first');
  const [done, setDone] = useState<number[]>(saved.done ?? []);

  useEffect(() => {
    try { window.localStorage.setItem(STORAGE, JSON.stringify({ subject, unit, term, done })); } catch { /* the plan still works for this visit */ }
  }, [subject, unit, term, done]);

  const subjectSlides = useMemo(() => specimens.filter((s) => s.department === subject && specimenMedia[s.id]), [subject]);
  const units = useMemo(() => subcategoryOptions(subject, subjectSlides), [subject, subjectSlides]);

  // A different subject or unit has a different set of days, so the ticks start again. Only a real
  // change clears them: clearing on mount wiped the plan that had just been read back, and the save
  // effect then wrote the empty list over it.
  const lastScope = useRef(`${saved.subject ?? 'histology'}|${saved.unit ?? 'all'}`);
  useEffect(() => {
    const scope = `${subject}|${unit}`;
    if (scope === lastScope.current) return;
    lastScope.current = scope;
    setDone([]);
  }, [subject, unit]);

  const ordered = useMemo(() => {
    const list = subjectSlides.filter((s) => inSubcategory(subject, s, unit));
    // Whole subject: the site's own unit order, then the Arabic title. One unit: the Arabic title.
    const order = units.map((entry) => entry.id);
    const rankOf = (item: (typeof list)[number]) => {
      const index = order.findIndex((id) => inSubcategory(subject, item, id));
      return index < 0 ? order.length : index;
    };
    return [...list].sort((a, b) => rankOf(a) - rankOf(b) || a.title.ar.localeCompare(b.title.ar, 'ar'));
  }, [subjectSlides, subject, unit, units]);

  const days = useMemo(() => {
    const base = Math.floor(ordered.length / DAYS);
    const extra = ordered.length % DAYS;
    const out: { index: number; slides: typeof ordered }[] = [];
    let cursor = 0;
    for (let day = 0; day < DAYS; day++) {
      const size = base + (day < extra ? 1 : 0);
      out.push({ index: day + 1, slides: ordered.slice(cursor, cursor + size) });
      cursor += size;
    }
    return out;
  }, [ordered]);

  const unitLabel = units.find((entry) => entry.id === unit)?.label[lang] ?? (ar ? 'كل المادة' : 'Whole subject');
  const subjectLabel = departments.find((entry) => entry.id === subject)?.label[lang] ?? '';
  const termLabel = term === 'first' ? (ar ? 'الترم الأول' : 'Term 1') : (ar ? 'الترم التاني' : 'Term 2');
  const doneCount = done.length;

  function toggleDay(day: number) {
    setDone((current) => current.includes(day) ? current.filter((value) => value !== day) : [...current, day]);
  }

  return (
    <div className="page page-challenge">
      <div className="eyebrow">{ar ? 'مسار المادة' : 'SUBJECT PATH'}</div>
      <h1 className="chal-title">{ar ? 'من المنهج للعملي في ٧ أيام' : 'From the syllabus to the practical in 7 days'}</h1>
      <p className="chal-lead">
        {ar
          ? 'اختار مادتك والوحدة اللي هتمتحن فيها، والموقع يقسم شرائحها على ٧ أيام قبل العملي.'
          : 'Pick your subject and the unit you are being examined on, and the site splits its slides over seven days before the practical.'}
      </p>

      <div className="chal-panel">
        <h2 className="spot-label">{ar ? 'المادة' : 'Subject'}</h2>
        <div className="spot-chips">{departments.map((entry) => <button key={entry.id} className={subject === entry.id ? 'is-active' : ''} onClick={() => { setSubject(entry.id); setUnit('all'); }}>{entry.label[lang]}</button>)}</div>

        <h2 className="spot-label">{ar ? 'الوحدة' : 'Unit'}</h2>
        <div className="spot-chips">
          <button className={unit === 'all' ? 'is-active' : ''} onClick={() => setUnit('all')}>{ar ? 'كل المادة' : 'Whole subject'} · {subjectSlides.length}</button>
          {units.map((entry) => <button key={entry.id} className={unit === entry.id ? 'is-active' : ''} onClick={() => setUnit(entry.id)}>{entry.label[lang]} · {entry.count}</button>)}
        </div>

        <h2 className="spot-label">{ar ? 'الترم' : 'Term'}</h2>
        <div className="spot-chips">
          <button className={term === 'first' ? 'is-active' : ''} onClick={() => setTerm('first')}>{ar ? 'الترم الأول' : 'Term 1'}</button>
          <button className={term === 'second' ? 'is-active' : ''} onClick={() => setTerm('second')}>{ar ? 'الترم التاني' : 'Term 2'}</button>
        </div>
        <p className="chal-hint">
          {ar
            ? 'الترم بيتحفظ مع خطتك زي ما انت مختارها. مفيش ربط رسمي على الموقع بين الترم والوحدات، والوحدات نفسها تجميعات حسب عنوان الشريحة.'
            : 'The term is saved with your plan as you chose it. The site does not map terms to units, and the units themselves are groupings by slide title.'}
        </p>
      </div>

      <div className="chal-panel path-summary">
        <h2 className="chal-sub">{subjectLabel} · {unitLabel}</h2>
        <p className="chal-hint">
          {ordered.length === 0
            ? (ar ? 'الوحدة دي مفيهاش شرائح.' : 'This unit has no slides.')
            : ar
              ? `${ordered.length} شريحة على ${DAYS} أيام · ${Math.max(1, Math.round(ordered.length / DAYS))} في اليوم · ${termLabel} · خلصت ${doneCount} من ${DAYS}`
              : `${ordered.length} slides over ${DAYS} days · about ${Math.max(1, Math.round(ordered.length / DAYS))} a day · ${termLabel} · ${doneCount} of ${DAYS} done`}
        </p>
        {ordered.length > 0 && (
          <p>
            <Link className="button button-primary" to={`/microscope?slide=${ordered[0].id}`}>{ar ? 'ابدأ من أول شريحة' : 'Start at the first slide'}</Link>{' '}
            <Link className="button" to={`/microscope?slide=${ordered[Math.min(ordered.length - 1, Math.floor(ordered.length / 2))].id}`}>{ar ? 'افتح النص' : 'Open the middle'}</Link>
          </p>
        )}
      </div>

      {days.map((day) => (
        <section key={day.index} className={`chal-panel path-day${done.includes(day.index) ? ' is-done' : ''}`}>
          <div className="path-day-head">
            <h2 className="chal-sub">{ar ? `اليوم ${day.index}` : `Day ${day.index}`}</h2>
            <button type="button" className={`path-day-check${done.includes(day.index) ? ' is-done' : ''}`} onClick={() => toggleDay(day.index)} aria-pressed={done.includes(day.index)}>
              {done.includes(day.index) ? (ar ? 'خلصت ✓' : 'Done ✓') : (ar ? 'علّمه خلص' : 'Mark done')}
            </button>
          </div>
          {day.slides.length === 0 ? (
            <p className="chal-hint">{ar ? 'يوم راحة.' : 'Rest day.'}</p>
          ) : (
            <>
              <p className="chal-hint">{ar ? `${day.slides.length} شريحة` : `${day.slides.length} slides`}</p>
              <ol className="path-day-slides">
                {day.slides.slice(0, 6).map((slide) => (
                  <li key={slide.id}><Link to={`/microscope?slide=${slide.id}`}>{slide.title[lang]}</Link></li>
                ))}
                {day.slides.length > 6 && <li className="path-day-more">{ar ? `و ${day.slides.length - 6} كمان` : `and ${day.slides.length - 6} more`}</li>}
              </ol>
            </>
          )}
        </section>
      ))}

      <p className="chal-hint">
        {ar
          ? 'الترتيب جوه الوحدة ترتيب الموقع (وحدات المادة، وبعدها الاسم). مش ترتيب منهج رسمي، والصور والمصادر في صفحة كل شريحة.'
          : 'The order inside a unit is the site order (the subject units, then the name). It is not an official syllabus order; credits are on each slide page.'}
      </p>
    </div>
  );
}
