import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { msAvailable, startMicrosoft } from '../lib/msAuth';

// Where the Microsoft button goes while the app registration does not exist yet. It is conditional: the
// moment /api/ms/config carries a client id, this page sends the visitor straight into the real sign-in
// instead, so nobody has to remember to take it down.
export function MsComingPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    void msAvailable().then((on) => {
      if (on) { void startMicrosoft(); return; }
      setChecked(true);
    });
  }, []);

  return (
    <div className="page page-ms-coming">
      <div className="eyebrow">{ar ? 'حساب الجامعة' : 'UNIVERSITY ACCOUNT'}</div>
      <h1>{ar ? 'الدخول بحساب مايكروسوفت بيتضاف دلوقتي' : 'Microsoft sign-in is being added'}</h1>
      <p>
        {ar
          ? 'الشغلة لسه بتتظبط من ناحية حساب الجامعة. لحد ما تخلص، ادخل بحساب جوجل من نفس الصفحة، وكل حاجة هتفضل زي ما هي: نتايجك وتقدمك وامتحاناتك بتتفتح بنفس الحساب.'
          : 'This is still being set up on the university account side. Until it is ready, sign in with Google on the same page; everything stays the same: your scores, your progress and your exams open with the same account.'}
      </p>
      {checked && (
        <p className="exam-hint">
          {ar ? 'لو شفت الصفحة دي وانت عندك حساب جامعة، قول للدكتور اللي بيدير الموقع.' : 'If you see this page and you have a university account, tell the doctor who runs the site.'}
        </p>
      )}
      <p><Link to="/exam">{ar ? 'ارجع لصفحة الامتحانات' : 'Back to the exam page'}</Link></p>
      <p><Link to="/">{ar ? 'الرئيسية' : 'Home'}</Link></p>
    </div>
  );
}
