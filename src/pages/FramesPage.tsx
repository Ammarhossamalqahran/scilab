import { useState } from 'react';
import { FramedAvatar } from '../components/FramedAvatar';
import { FRAMES } from '../data/frames';
import { usePreferences } from '../app/PreferencesContext';

// Showcase of every frame at large size (preview only: nothing here is unlocked or saved).
export function FramesPage() {
  const { locale } = usePreferences(); const ar = locale === 'ar'; const [avatar] = useState<string | null>(null);
  return (
    <div className="page-narrow" style={{ padding: '16px 14px 40px' }}>
      <h1>{ar ? 'معرض الإطارات' : 'Frame showcase'}</h1>
      <p>{ar ? 'كل الإطارات بحجم كبير. للمعاينة بس.' : 'Every frame at large size. Preview only.'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 18 }}>
        {FRAMES.map((f) => (
          <div key={f.id} style={{ textAlign: 'center', display: 'grid', justifyItems: 'center', gap: 4 }}>
            <FramedAvatar frame={f.id} id={avatar} size={70} full />
            <b>{f.name[ar ? 'ar' : 'en']}</b><small>{f.how[ar ? 'ar' : 'en']}</small>
          </div>
        ))}
      </div>
    </div>
  );
}
