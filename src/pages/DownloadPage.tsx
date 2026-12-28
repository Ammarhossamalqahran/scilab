import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';

// The Android app, at one link that never changes. Everything printed here comes from /api/app/version,
// which is generated from the same record as the file itself, so the page cannot describe a different
// build than the one being downloaded.
type Release = { versionCode: number; versionName: string; publishedAt: string; notesAr: string; url: string; published: boolean; sha256: string | null; size: number | null };

export function DownloadPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [rel, setRel] = useState<Release | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch('/api/app/version')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((b: Release) => { if (alive) setRel(b); })
      .catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, []);

  const mb = rel?.size ? (rel.size / 1024 / 1024).toFixed(1) : null;
  const when = rel ? new Date(rel.publishedAt) : null;
  const dateLabel = when ? new Intl.DateTimeFormat(ar ? 'ar-EG' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(when) : null;

  return (
    <div className="page">
      <div className="module-page-head">
        <div>
          <Link to="/" className="back-link">← {ar ? 'رجوع' : 'Back'}</Link>
          <div className="eyebrow"><span className="eyebrow-line" />{ar ? 'تطبيق أندرويد' : 'ANDROID APP'}</div>
          <h1 className="page-title">{ar ? 'تطبيق مجهرك' : 'The Mijharak app'}</h1>
          <p className="page-intro">{ar
            ? 'نفس الشرائح والرسومات على الموبايل. الشرائح والفلاش كاردز بتشتغل من غير نت بعد ما تفتحها مرة، إنما الامتحانات والتحديات محتاجة نت. اللينك ده ثابت، وأي إصدار جديد بينزل مكان القديم.'
            : 'The same slides and diagrams on the phone. Slides and flashcards work offline once you have opened them; exams and challenges need a connection. This link never changes: every new release replaces the old file behind it.'}</p>
        </div>
      </div>

      {failed && <p>{ar ? 'مش قادر أجيب بيانات الإصدار دلوقتي. جرّب تحديث الصفحة.' : 'Could not load the release details. Try refreshing.'}</p>}

      {rel && !rel.published && <p>{ar ? 'النسخة لسه مش منشورة.' : 'No build is published yet.'}</p>}

      {rel && rel.published && (
        <>
          <ul className="daily-facts">
            <li className="daily-fact">{ar ? 'الإصدار' : 'Version'}: <bdi dir="ltr">{rel.versionName} ({rel.versionCode})</bdi></li>
            <li className="daily-fact">{ar ? 'تاريخ البناء' : 'Built'}: <bdi dir="ltr">{dateLabel}</bdi></li>
            <li className="daily-fact">{ar ? 'الحجم' : 'Size'}: <bdi dir="ltr">{mb} MB</bdi></li>
            <li className="daily-fact">sha256: <bdi dir="ltr" style={{ wordBreak: 'break-all', fontSize: '0.85em' }}>{rel.sha256}</bdi></li>
          </ul>
          {rel.notesAr && <p className="daily-lead">{rel.notesAr}</p>}
          <div className="daily-actions">
            <a className="button button-primary" href={rel.url} download>{ar ? 'نزّل التطبيق (APK)' : 'Download the APK'}</a>
          </div>
          <p className="daily-hint">{ar
            ? 'لو عندك نسخة قديمة، التنزيل فوقيها بيحدّثها وبيسيب بياناتك زي ما هي. الموبايل ممكن يسألك تسمح بالتثبيت من المتصفح، وافق.'
            : 'Installing over an older copy updates it and keeps your data. Your phone may ask permission to install from the browser; allow it.'}</p>
        </>
      )}
    </div>
  );
}
