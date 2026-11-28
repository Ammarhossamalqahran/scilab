import { FramedAvatar } from '../components/FramedAvatar';
import { FRAMES, TIERS, tierOf } from '../data/frames';
import { usePreferences } from '../app/PreferencesContext';

// Showcase of every frame at large size, grouped by tier (preview only: nothing here is unlocked or saved).
export function FramesPage() {
  const { locale } = usePreferences(); const L = locale === 'ar' ? 'ar' : 'en'; const ar = L === 'ar';
  const rep: Record<number, string> = { 1: 'gold', 2: 'streak7', 3: 'streak14', 4: 'streak30', 5: 'streak60', 6: 'rank1-month', 7: 'rank1-x3' };
  return (
    <div className="page-narrow" style={{ padding: '16px 14px 40px' }} dir={ar ? 'rtl' : 'ltr'}>
      <h1>{ar ? 'مستويات الإطارات' : 'Frame tiers'}</h1>
      <p>{ar ? 'كل مستوى ليه لون وشكل مختلف. عدد النقط تحت الإطار هو رقم المستوى. للمعاينة بس.' : 'Each tier has its own colour and shape. The dots under a frame show its tier number. Preview only.'}</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(120px,1fr))', gap: 10, margin: '14px 0 26px' }} aria-label={ar ? 'السلم' : 'Ladder'}>
        {TIERS.map((t) => (
          <div key={t.n} style={{ textAlign: 'center', display: 'grid', justifyItems: 'center', gap: 2 }}>
            <FramedAvatar frame={rep[t.n]} size={44} full />
            <b>{t.n} · {t.name[L]}</b><small>{t.look[L]}</small>
          </div>
        ))}
      </div>
      {TIERS.map((t) => {
        const list = FRAMES.filter((f) => tierOf(f.id) === t.n);
        return (
          <section key={t.n} style={{ marginBottom: 22, paddingTop: 14 }}>
            <h2 style={{ fontSize: 18, margin: '0 0 8px' }}>{ar ? `المستوى ${t.n}` : `Tier ${t.n}`} · {t.name[L]}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(150px,1fr))', gap: 18 }}>
              {list.map((f) => (
                <div key={f.id} style={{ textAlign: 'center', display: 'grid', justifyItems: 'center', gap: 4 }}>
                  <FramedAvatar frame={f.id} size={70} full />
                  <b>{f.name[L]}</b><small>{f.how[L]}</small>
                </div>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}
