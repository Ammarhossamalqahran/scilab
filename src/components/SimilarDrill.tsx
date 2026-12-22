import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { specimenMedia } from '../data/specimenMedia';
import { lookAlikeIds } from '../lib/lookAlikes';

// After a slide is answered wrong, the slides that look closest to it are the ones the student is
// really confusing it with. This offers them with a one-tap comparison, using the site's own
// subcategory match, so the drill is built from the mistake rather than a new set of content.
export function SimilarDrill({ id }: { id: string }) {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const others = lookAlikeIds(id, locale, 2);
  if (!others.length) return null;
  return (
    <aside className="similar-drill" aria-label={ar ? 'شرائح بتتشابه معاها' : 'Slides that look closest'}>
      <p className="similar-drill-head">{ar ? 'بتتلخبط بينها وبين: ' : 'Easily confused with: '}</p>
      <ul>
        {others.map((other) => {
          const specimen = specimens.find((s) => s.id === other)!;
          const media = specimenMedia[other];
          return (
            <li key={other}>
              {media && <img src={media.src.replace('/specimens/', '/specimens/thumbs/')} alt="" width="56" height="48" loading="lazy" />}
              <div>
                <b>{specimen.title[locale]}</b>
                <Link to={`/compare?a=${id}&b=${other}`}>{ar ? 'قارن الفرق بينهم' : 'Compare the two'}</Link>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
