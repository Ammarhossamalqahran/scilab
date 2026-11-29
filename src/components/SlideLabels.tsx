import { useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { slideLabels } from '../data/slideLabels';
import { specimenMedia } from '../data/specimenMedia';

// Optional labelled photo for a few slides. Closed by default so it never spoils a "name this slide" test.
export function hasSlideLabels(id: string) { return !!slideLabels[id]; }

export function SlideLabels({ id }: { id: string }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const set = slideLabels[id];
  const media = specimenMedia[id];
  const [open, setOpen] = useState(false);
  if (!set || !media) return null;
  return (
    <section className="slide-labels">
      <button type="button" className="quiet-button" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? (ar ? 'إخفاء الصورة المسمّاة' : 'Hide labelled photo') : (ar ? `صورة مسمّاة (${set.pins.length} علامة)` : `Labelled photo (${set.pins.length} pins)`)}
      </button>
      {open && (
        <>
          <div className="slide-labels-photo">
            <img src={media.src} alt={ar ? 'صورة الشريحة بعلامات مرقّمة' : 'Slide photo with numbered pins'} />
            {set.pins.map((p, i) => (
              <span key={i} className="slide-pin" style={{ left: `${p.x}%`, top: `${p.y}%` }} aria-label={`${i + 1}: ${set.terms[p.t][ar ? 'ar' : 'en']}`}>{i + 1}</span>
            ))}
          </div>
          <ol className="slide-labels-list">
            {set.pins.map((p, i) => {
              const term = set.terms[p.t];
              return <li key={i} value={i + 1}><b>{term[ar ? 'ar' : 'en']}</b></li>;
            })}
          </ol>
          <h4>{ar ? 'التعريفات (نص إنجليزي من ويكيبيديا)' : 'Definitions (Wikipedia text)'}</h4>
          <ul className="slide-labels-defs">
            {set.terms.map((term, i) => (
              <li key={i}><b>{term[ar ? 'ar' : 'en']}:</b> <span lang="en" dir="ltr">{term.definition}</span> <a href={`https://en.wikipedia.org/wiki/${term.page}`} target="_blank" rel="noreferrer">{`Wikipedia: ${term.label}`}</a></li>
            ))}
          </ul>
          <small>{ar
            ? 'العلامات متحطة بالنظر للصورة، والتعريفات للتركيب بشكل عام (ويكيبيديا، CC BY-SA 4.0) مش للعينة دي بالذات. الأسماء العربية ترجمة محتاجة مراجعة متخصص.'
            : 'Pins were placed by looking at the photo. Definitions describe the structure in general (Wikipedia, CC BY-SA 4.0), not this exact specimen. Arabic names are translations that need specialist review.'}</small>
        </>
      )}
    </section>
  );
}
