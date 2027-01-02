import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';

// The Android app, at one link that never changes. Everything printed here comes from /api/app/version,
// which is generated from the same record as the file itself, so the page cannot describe a different
// build than the one being downloaded.
// What the page prints: a title, one line about what the app is, the download button and the note under it.
// No version, no date, no size, no hash: a person downloading an app does not need the build's paperwork, and
// printing it invites reading a hash as if it were a warning. The record still serves all of it from
// /api/app/version for the app's own update check, and the file still carries x-apk-sha256 for verification.
type Release = { versionCode: number; versionName: string; minAndroid?: number; publishedAt: string; url: string; published: boolean; sha256: string | null; size: number | null };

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

  // The minimum lives in the release record, not in this page: 24 is Android 7.0. A phone older than that
  // is the only one told, and it is told plainly, because the install is what will fail, not the site.
  const androidMajor = (() => { const m = /Android\s+(\d+)/i.exec(navigator.userAgent); return m ? Number(m[1]) : null; })();
  const tooOld = !!rel?.minAndroid && androidMajor !== null && androidMajor < 7 && rel.minAndroid >= 24;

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
          {tooOld && <p className="daily-hint">{ar
            ? 'التطبيق بقى محتاج أندرويد 7.0 أو أحدث، فالنسخة الجديدة مش هتتثبت على الموبايل ده. تقدر تكمّل من المتصفح زي ما انت، وكل حاجة بتشتغل.'
            : 'The app now needs Android 7.0 or newer, so the new build will not install on this phone. You can keep using the site in your browser; everything works there.'}</p>}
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
