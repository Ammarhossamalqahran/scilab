import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { DiagramArtwork } from '../schemas/DiagramArtwork';
import { diagramCategories, diagrams, type DiagramCategory, type ScientificDiagram } from '../data/diagramData';

const PER_PAGE = 16;

// A card draws its plate only when it is about to reach the screen. 198 plates on one page meant 217
// inline SVGs built up front and a page 77,845px tall; now one page of plates is built at a time.
function PlatePreview({ diagram }: { diagram: ScientificDiagram }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || near) return;
    if (typeof IntersectionObserver === 'undefined') { setNear(true); return; }
    const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: '1200px 0px' });
    io.observe(el);
    // A fast fling past a plate can skip its intersection, which used to leave a blank card behind the
    // student. Whatever has not been drawn by then is drawn anyway, so a card is never empty.
    const fallback = window.setTimeout(() => setNear(true), 2500);
    return () => { io.disconnect(); window.clearTimeout(fallback); };
  }, [near]);
  return <div className="schema-thumb" ref={ref}>{near ? <DiagramArtwork diagram={diagram} compact /> : <span className="schema-thumb-wait" aria-hidden="true" />}</div>;
}

export function SchemasPage() {
  const { locale, t } = usePreferences();
  const lang = locale;
  const [params, setParams] = useSearchParams();
  const category = (params.get('category') as DiagramCategory | null) ?? 'all';
  const requested = Math.max(1, Number(params.get('page') ?? 1) || 1);
  const filtered = useMemo(() => category === 'all' ? diagrams : diagrams.filter((diagram) => diagram.category === category), [category]);
  const pages = Math.max(1, Math.ceil(filtered.length / PER_PAGE));
  const page = Math.min(requested, pages);
  const shown = filtered.slice((page - 1) * PER_PAGE, page * PER_PAGE);

  function go(next: { page?: number; category?: DiagramCategory | 'all' }) {
    const p = new URLSearchParams(params);
    if (next.category !== undefined) { if (next.category === 'all') p.delete('category'); else p.set('category', next.category); p.delete('page'); }
    if (next.page !== undefined) { if (next.page <= 1) p.delete('page'); else p.set('page', String(next.page)); }
    setParams(p, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="page schemas-page">
      <div className="module-page-head schema-page-head">
        <div>
          <Link to="/" className="back-link">← {t('backToOverview')}</Link>
          <div className="eyebrow"><span className="eyebrow-line" />{t('schemasEyebrow')}</div>
          <h1 className="page-title">{t('schemasTitle')}</h1>
          <p className="page-intro">{t('schemasDescription')}</p>
        </div>
        <div className="atlas-total"><b>{String(diagrams.length).padStart(2, '0')}</b><span>{lang === 'ar' ? 'صفائح علمية أولية' : 'VERIFIED PLATES'}</span></div>
      </div>
      <div className="schema-toolbar">
        <div className="schema-filter-label"><span className="filter-reticle">⌖</span>{t('allCategories')}</div>
        <div className="schema-filters" role="group" aria-label={t('allCategories')}>
          <button type="button" className={`filter-chip${category === 'all' ? ' is-selected' : ''}`} onClick={() => go({ category: 'all' })} aria-pressed={category === 'all'}>{t('allCategories')}<b>{String(diagrams.length).padStart(2, '0')}</b></button>
          {diagramCategories.map((item) => <button key={item.id} type="button" className={`filter-chip${category === item.id ? ' is-selected' : ''}`} onClick={() => go({ category: item.id })} aria-pressed={category === item.id}><span>{item.title[lang]}</span></button>)}
        </div>
      </div>
      <p className="schema-pagecount" role="status" aria-live="polite">
        {lang === 'ar'
          ? `صفحة ${page} من ${pages} · ${filtered.length} لوحة، ${shown.length} على الصفحة`
          : `Page ${page} of ${pages} · ${filtered.length} plates, ${shown.length} on this page`}
      </p>
      <div className="schema-card-grid">
        {shown.map((diagram, index) => {
          const categoryTitle = diagramCategories.find((item) => item.id === diagram.category)!.title[lang];
          const plateNo = (page - 1) * PER_PAGE + index + 1;
          const named = diagram.structures.slice(0, 6);
          return (
            <Link to={`/schemas/${diagram.id}`} className="schema-card" key={diagram.id}>
              <PlatePreview diagram={diagram} />
              <div className="schema-card-body">
                <div className="schema-card-top"><span className="schema-category">{categoryTitle}</span><span className="schema-card-index">PLATE / {String(plateNo).padStart(3, '0')}</span></div>
                <h2>{diagram.title[lang]}{diagram.needsReview && <small className="needs-review-tag"> · {lang === 'ar' ? 'تحتاج مراجعة' : 'needs review'}</small>}</h2>
                <p>{diagram.summary[lang]}</p>
                {/* The labels drawn inside the plate are unreadable at card size, so every plate also
                    lists its structures by number. */}
                <ol className="schema-structures" aria-label={lang === 'ar' ? 'تراكيب اللوحة' : 'Structures on this plate'}>
                  {named.map((structure, i) => <li key={structure.id}><span>{String(i + 1).padStart(2, '0')}</span>{structure.name[lang]}</li>)}
                  {diagram.structures.length > named.length && <li className="schema-structures-more">+{diagram.structures.length - named.length} {lang === 'ar' ? 'تراكيب تانية' : 'more structures'}</li>}
                </ol>
                <div className="schema-card-footer"><span>{diagram.structures.length} {lang === 'ar' ? 'تراكيب تفاعلية' : 'INTERACTIVE STRUCTURES'}</span><span className="schema-open">↗</span></div>
              </div>
            </Link>
          );
        })}
      </div>
      <nav className="schema-pager" aria-label={lang === 'ar' ? 'تنقّل بين الصفحات' : 'Page navigation'}>
        <button type="button" className="button" disabled={page <= 1} onClick={() => go({ page: page - 1 })}>{lang === 'ar' ? 'اللي قبلها' : 'Previous'}</button>
        <label className="schema-pager-jump">
          <span>{lang === 'ar' ? 'صفحة' : 'Page'}</span>
          <select value={page} onChange={(e) => go({ page: Number(e.target.value) })} aria-label={lang === 'ar' ? 'اختار صفحة' : 'Choose a page'}>
            {Array.from({ length: pages }, (_, i) => <option key={i} value={i + 1}>{`${i + 1} / ${pages}`}</option>)}
          </select>
        </label>
        <button type="button" className="button" disabled={page >= pages} onClick={() => go({ page: page + 1 })}>{lang === 'ar' ? 'اللي بعدها' : 'Next'}</button>
      </nav>
      <div className="schema-caveat"><span>◈</span><p>{lang === 'ar' ? 'رسومات تعليمية مبسطة ومسنودة بمراجع أكاديمية. راجع المراجع داخل كل صفيحة.' : 'Simplified educational diagrams backed by academic references. Open each plate to review its sources.'}</p></div>
    </div>
  );
}
