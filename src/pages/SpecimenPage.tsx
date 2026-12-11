import { useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { specimens } from '../data/scientificData';
import { MicroscopePage } from './MicroscopePage';

// /specimen/<id> is the shareable, searchable address of one slide: the microscope opens on it,
// and the page keeps its own title instead of the generic section title.
export function SpecimenPage() {
  const { specimenId } = useParams();
  const { locale } = usePreferences();
  const specimen = specimens.find((item) => item.id === specimenId);
  useEffect(() => {
    if (specimen) document.title = `${specimen.title[locale]} | ${locale === 'ar' ? 'مجهرك' : 'Mijharak'}`;
  }, [specimen, locale]);
  return <MicroscopePage specimenId={specimenId} />;
}
