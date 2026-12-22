import { useMemo, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { subcategoryOptions } from '../data/subcategories';
import { DEPARTMENTS, readScope, resolveList, scopeIds, writeScope, type Scope } from '../lib/syllabusScope';

// Chooses which slides the questions come from: the whole atlas, one subject, one unit of a subject,
// or a list pasted from the course sheet. The choice is kept on the device and used by both the spot
// test and the exam hall. "Everything" is the default, so a student who does not choose is unaffected.
export function SyllabusScopePicker({ scope, onChange, compact = false }: { scope: Scope; onChange: (scope: Scope) => void; compact?: boolean }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [open, setOpen] = useState(false);
  const [paste, setPaste] = useState('');
  const [listMsg, setListMsg] = useState('');

  const ids = useMemo(() => scopeIds(scope), [scope]);
  const count = ids ? ids.size : specimens.length;
  const subject = scope.kind === 'unit' ? scope.subject : null;
  const units = useMemo(() => subject ? subcategoryOptions(subject, specimens.filter((s) => s.department === subject)) : [], [subject]);

  function set(next: Scope) { writeScope(next); onChange(next); }
  function usePasted() {
    const found = resolveList(paste);
    if (!found.length) { setListMsg(ar ? 'مفيش شرائح اتطابقت. اكتب أسماء الشرائح زي ما هي في الميكروسكوب، سطر لكل شريحة.' : 'No slides matched. Use the slide names as they appear in the microscope, one per line.'); return; }
    setListMsg(ar ? `اتطابقت ${found.length} شريحة.` : `${found.length} slides matched.`);
    set({ kind: 'list', ids: found, label: ar ? 'قائمة المحاضرة' : 'Lecture list' });
  }

  const subjectName = scope.kind === 'unit' ? (DEPARTMENTS.find((d) => d.id === scope.subject)?.[locale] ?? '') : '';
  const unitName = scope.kind === 'unit' ? (units.find((u) => u.id === scope.unit)?.label[locale] ?? (ar ? 'كل المادة' : 'Whole subject')) : '';
  const summary = scope.kind === 'all'
    ? (ar ? `كل الشرائح · ${specimens.length}` : `All slides · ${specimens.length}`)
    : scope.kind === 'list'
      ? (ar ? `قائمة المحاضرة · ${count} شريحة` : `Your lecture list · ${count} slides`)
      : `${subjectName} · ${unitName} · ${count}`;

  return (
    <div className={`scope-picker${compact ? ' is-compact' : ''}`}>
      <div className="scope-summary">
        <span className="scope-summary-label">{ar ? 'نطاق الأسئلة' : 'Question scope'}</span>
        <b>{summary}</b>
        <button type="button" className="quiet-button scope-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>{open ? (ar ? 'اقفل' : 'Close') : (ar ? 'غيّر' : 'Change')}</button>
      </div>
      {open && (
        <div className="scope-body">
          <p className="scope-note">{ar
            ? 'الافتراضي إن الأسئلة من كل الشرائح. اختار المادة والوحدة اللي هتمتحن فيها، أو الصق قائمة شرائح محاضرتك، وهنسألك من الشرائح دي بس.'
            : 'By default the questions come from every slide. Pick your subject and unit, or paste your course slide list, and the questions come only from those slides.'}</p>
          <div className="scope-chips">
            <button type="button" className={scope.kind === 'all' ? 'is-active' : ''} onClick={() => set({ kind: 'all' })}>{ar ? `كل الشرائح · ${specimens.length}` : `All slides · ${specimens.length}`}</button>
          </div>
          {DEPARTMENTS.map((dept) => (
            <div className="scope-subject" key={dept.id}>
              <button type="button" className={`scope-subject-name${scope.kind === 'unit' && scope.subject === dept.id ? ' is-active' : ''}`} onClick={() => set({ kind: 'unit', subject: dept.id, unit: 'all' })}>{dept[locale]}</button>
              {scope.kind === 'unit' && scope.subject === dept.id && (
                <div className="scope-chips scope-units">
                  <button type="button" className={scope.unit === 'all' ? 'is-active' : ''} onClick={() => set({ kind: 'unit', subject: dept.id, unit: 'all' })}>{ar ? 'كل المادة' : 'Whole subject'}</button>
                  {units.map((unit) => <button type="button" key={unit.id} className={scope.unit === unit.id ? 'is-active' : ''} onClick={() => set({ kind: 'unit', subject: dept.id, unit: unit.id })}>{unit.label[locale]} · {unit.count}</button>)}
                </div>
              )}
            </div>
          ))}
          <label className="scope-paste">
            <span>{ar ? 'أو الصق قائمة شرائح محاضرتك' : 'Or paste your course slide list'}</span>
            <textarea value={paste} rows={4} dir="auto" onChange={(e) => { setPaste(e.target.value); setListMsg(''); }} placeholder={ar ? 'سطر لكل شريحة: الاسم الإنجليزي أو العربي' : 'One slide per line: English or Arabic name'} />
          </label>
          <div className="scope-actions">
            <button type="button" className="button" disabled={paste.trim().length < 4} onClick={usePasted}>{ar ? 'استخدم القائمة' : 'Use this list'}</button>
            {listMsg && <small>{listMsg}</small>}
          </div>
        </div>
      )}
    </div>
  );
}

export function useScopeState(initial?: Scope) {
  const [scope, setScope] = useState<Scope>(() => initial ?? readScope());
  return [scope, setScope] as const;
}
