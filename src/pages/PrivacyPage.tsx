import { usePreferences } from '../app/PreferencesContext';
import { Link } from 'react-router-dom';

// What the site keeps, said plainly. Every line here is checked against the code: the account row, the
// scores, the progress, the page views, the exam attempts and their flags, the opinions and the photos.
export function PrivacyPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  return (
    <div className="page page-privacy">
      <div className="eyebrow">{ar ? 'الخصوصية' : 'PRIVACY'}</div>
      <h1>{ar ? 'بنحفظ إيه عنك، وفين، ومين بيشوفه' : 'What we keep about you, where, and who sees it'}</h1>

      <h2>{ar ? 'اللي بنحفظه' : 'What we store'}</h2>
      <ul>
        <li>{ar ? 'لو سجّلت دخول: إيميل حسابك واسمك ومزوّد الدخول (جوجل، ومايكروسوفت لما يتفتح). مابناخدش كلمة سر حسابك.' : 'If you sign in: your account email, your name, and which provider you used (Google, and Microsoft when it opens). We never see your password.'}</li>
        <li>{ar ? 'نتايجك في التحديات وتقدمك في المذاكرة، عشان ترجع تلاقيهم على أي جهاز.' : 'Your challenge scores and your study progress, so they come back on any device.'}</li>
        <li>{ar ? 'محاولات الامتحان: الدرجة، ووقت التسليم، والملاحظات اللي بتتسجل أثناء الورقة (الخروج من التاب أو من الشاشة الكاملة، فتح أدوات المطوّر، محاولة نسخ أو لزق أو طباعة، شاشة تانية، الوقت اللي كنت بعيد فيه عن الورقة، ومحاولة الدخول من شبكة VPN).' : 'Exam attempts: the score, when you handed in, and the notes recorded during the paper (leaving the tab or full screen, opening developer tools, trying to copy, paste or print, a second screen, the time you were away from the paper, and a VPN or hosting network at entry).'}</li>
        <li>{ar ? 'الآراء اللي تبعتها، والصور اللي ترفعها لو رفعت، واسمك وصورتك لو وافقت عليهم.' : 'Opinions you send, photos you upload if you upload any, and your name and photo if you approved them.'}</li>
        <li>{ar ? 'زيارات الصفحات: الصفحة، والوقت اللي قعدته عليها، والصفحة اللي جيت منها، ونوع الجهاز، وحسابك لو كنت داخل. الزيارة من غير حساب بتتحسب من غير اسم.' : 'Page visits: the page, how long you stayed, the page you came from, the device type, and your account if you were signed in. A visit without an account is counted without a name.'}</li>
      </ul>

      <h2>{ar ? 'فين' : 'Where'}</h2>
      <p>{ar ? 'كله في قاعدة بيانات Cloudflare D1 على حساب صاحب الموقع، والموقع نفسه مستضاف على Cloudflare. تفاصيل الزيارات بتتمسح تلقائيًا بعد 90 يوم.' : 'All of it in a Cloudflare D1 database on the site owner\'s account, with the site itself hosted on Cloudflare. Visit details are deleted automatically after 90 days.'}</p>

      <h2>{ar ? 'مين بيشوف' : 'Who sees it'}</h2>
      <ul>
        <li>{ar ? 'صاحب الموقع، من لوحة المالك: الأعداد، والزيارات، والآراء، والصور اللي محتاجة موافقة.' : 'The site owner, from the owner page: the counts, the visits, the opinions, and photos waiting for approval.'}</li>
        <li>{ar ? 'الدكتور اللي عمل الكويز: إيميلك ودرجتك وملاحظات ورقتك في الكويز بتاعه هو بس، مش في كويزات غيره.' : 'The doctor who made a quiz: your email, your score and the notes on your paper for that quiz only, not for anyone else\'s quizzes.'}</li>
        <li>{ar ? 'مفيش إعلانات، ومفيش بيع بيانات، ومفيش مشاركة مع حد تاني.' : 'No ads, no selling data, and nothing shared with anyone else.'}</li>
      </ul>

      <h2>{ar ? 'الحذف' : 'Deletion'}</h2>
      <p>{ar ? 'لو عايز حسابك يتمسح، ابعت من زر «ابعت ملاحظة» اللي في الموقع واكتب إنك عايز تحذف حسابك. بيتشال حسابك ونتايجك ومحاولاتك، والآراء والصور اللي بعتها.' : 'If you want your account deleted, use the "send a note" button on the site and say so. Your account, scores, attempts, and anything you sent are removed.'}</p>

      <h2>{ar ? 'الكوكيز والتخزين على جهازك' : 'Cookies and storage on your device'}</h2>
      <p>{ar ? 'كوكي واحد للتسجيل، وتخزين على جهازك للغة والوضع اللي بتحبه وتقدمك قبل ما تسجل. مفيش كوكيز إعلانات ولا تتبع من مواقع تانية.' : 'One cookie for your sign-in, plus storage on your device for your language, theme and the progress you make before signing in. No advertising cookies and no tracking from other sites.'}</p>

      <p><Link to="/">{ar ? 'ارجع للرئيسية' : 'Back to the home page'}</Link></p>
    </div>
  );
}
