import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { fetchTermsVersion } from '../lib/terms';

// The terms a student agrees to before signing in. Written to be read: short lines, no promises the site cannot
// keep, and every claim here is one the code actually backs. The version printed at the bottom is the version the
// server records the agreement against, so bumping it asks everybody again.
export function TermsPage() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  const [version, setVersion] = useState('');
  useEffect(() => { void fetchTermsVersion().then(setVersion); }, []);
  return (
    <div className="page page-terms">
      <div className="eyebrow">{ar ? 'شروط الاستخدام' : 'TERMS OF USE'}</div>
      <h1>{ar ? 'قبل ما تدخل، اقرأ ده' : 'Read this before you sign in'}</h1>
      <p className="terms-lead">{ar
        ? 'دي شروط استخدام موقع مجهرك. لو مش موافق عليها، متسجّلش دخول ومتستخدمش الموقع.'
        : 'These are the terms for using Mijharak. If you do not agree with them, do not sign in and do not use the site.'}</p>

      <h2>{ar ? 'مين اللي ورا الموقع' : 'Who runs it'}</h2>
      <p>{ar
        ? 'مجهرك موقع مذاكرة عمله طالب في كلية الأمن السيبراني، جامعة السويدي للتكنولوجيا. الموقع مش تابع رسميًا للكلية ولا للجامعة، وصاحبه هو اللي بيديره وبيدفع استضافته وبيدير حساباته.'
        : 'Mijharak is a study site made by a student at the Faculty of Cybersecurity, Al-Sewedy University of Technology. It is not officially affiliated with the faculty or the university, and its owner runs it himself and pays for it.'}</p>

      <h2>{ar ? 'بناخد منك إيه' : 'What we take from you'}</h2>
      <ul>
        <li>{ar
          ? 'لما تدخل بجوجل أو بحساب الجامعة (مايكروسوفت): اسمك وإيميلك من الحساب ده، ومزوّد الدخول. مابناخدش كلمة سرك ومش بنقدر نشوفها.'
          : 'When you sign in with Google or with your university account (Microsoft): your name and email from that account, and which provider you used. We never take your password and cannot see it.'}</li>
        <li>{ar
          ? 'اللي بتعمله جوه الموقع: نتايجك، تقدمك، الأوسمة، محاولات الامتحان والملاحظات اللي بتتسجل أثناء الورقة، والزيارات.'
          : 'What you do inside the site: your scores, your progress, your badges, your exam attempts and the notes recorded during a paper, and your visits.'}</li>
        <li>{ar
          ? 'التفاصيل الكاملة عن ده في صفحة الخصوصية.'
          : 'The full detail is on the privacy page.'}</li>
      </ul>

      <h2>{ar ? 'مين بيشوف' : 'Who can see it'}</h2>
      <p>{ar
        ? 'صاحب الموقع (الإدارة) بيشوف الحسابات والنشاط: مين دخل، وإمتى، وإيه اللي عمله في الموقع، والامتحانات والملاحظات اللي اتسجلت فيها. ده موجود عشان الموقع يشتغل وللأمان، ومش بيتباع ولا بيتنشر لحد.'
        : 'The site owner (the administration) can see accounts and activity: who signed in, when, what they did on the site, and the exams and the notes recorded in them. This exists so the site works and stays safe. It is not sold and not published to anyone.'}</p>

      <h2>{ar ? 'قواعد الامتحان' : 'Exam rules'}</h2>
      <ul>
        <li>{ar
          ? 'الامتحان محاولة واحدة. الخروج من الصفحة، أو فتح تاب تاني، أو مكالمة جاية على الموبايل، أو قفل التطبيق، كلهم بينهوا المحاولة زي بعض.'
          : 'An exam is one attempt. Leaving the page, opening another tab, a call coming in on the phone, or closing the app all end the attempt the same way.'}</li>
        <li>{ar
          ? 'بعد ما تسلّم، الورقة نهائية ومفيش رجوع. الدكتور اللي عامل الكويز هو الوحيد اللي يقدر يفتح لك محاولة تانية.'
          : 'After you hand in, the paper is final and there is no going back. Only the doctor who made the quiz can open another attempt for you.'}</li>
        <li>{ar
          ? 'الغش — زي إنك تخلي حد تاني يدخل مكانك، أو تنسخ الأسئلة، أو تستخدم مساعدة بره المسموح — بيعرّض المحاولة للإلغاء والحساب للوقف، وده قرار الإدارة.'
          : 'Cheating, such as having someone else sign in as you, copying the questions, or using help that is not allowed, can void the attempt and suspend the account. That is the administration\'s call.'}</li>
      </ul>

      <h2>{ar ? 'المحتوى' : 'The content'}</h2>
      <p>{ar
        ? 'الموقع أداة مراجعة. المحتوى والأسئلة والصور بتساعدك تذاكر، بس مش بديل عن المحاضرات والكتب والمنهج الرسمي، ومفيش أي ضمان إنك هتاخد درجة معينة أو هتنجح. اللي بتحصل عليه من الموقع مش حجة على الكلية ولا على الدكتور.'
        : 'The site is a revision tool. The content, questions and images help you study, but they are not a substitute for lectures, books or the official curriculum, and nothing here guarantees a particular grade or that you pass. What you get from the site is not an argument with the faculty or the doctor.'}</p>

      <h2>{ar ? 'الحساب شخصي' : 'Your account is yours'}</h2>
      <p>{ar
        ? 'الحساب لحسابك انت بس. ممنوع تدّي حد اسمك ولا تدخل بحساب حد تاني، والايد اللي بتتشارك بتتعرض للوقف. انت مسؤول عن أي حاجة بتتعمل من حسابك.'
        : 'The account is yours alone. You may not let anyone use your name or sign in with someone else\'s account, and a shared login can be suspended. You are responsible for anything done from your account.'}</p>

      <h2>{ar ? 'استخدامك على مسؤوليتك' : 'Use is at your own risk'}</h2>
      <p>{ar
        ? 'الموقع بيشتغل على أحسن وجه نقدر عليه، بس ممكن يحصل توقف أو خطأ أو يفقد حاجة، ومفيش ضمان إنه شغال دايمًا أو إن بياناته محفوظة للأبد. بنغيّر الميزات أو نوقفها أو نوقف الموقع كله في أي وقت من غير إشعار مسبق.'
        : 'The site runs as well as we can make it, but it can stop, make a mistake or lose something, and there is no promise that it is always up or that anything is kept forever. Features can change, be removed or the whole site can stop at any time without notice.'}</p>

      <h2>{ar ? 'تغييرات في الشروط' : 'Changes to these terms'}</h2>
      <p>{ar
        ? 'لما الشروط تتغير، بنرفع رقم النسخة اللي تحت، والموقع بيطلب منك توافق تاني عند الدخول. لو فضلت تستخدم الموقع بعد التغيير، يبقى موافق على النسخة الجديدة. وقبل ما أي تغيير يشتغل، بننزّل إشعار في الموقع بتاريخ النسخة الجديدة، وبنبعته كإشعار على الموبايل لكل اللي مفعّل التنبيهات.'
        : 'When the terms change, the version number below goes up and the site asks you to agree again when you sign in. If you keep using the site after a change, you are agreeing to the new version. Before any change takes effect, a notice carrying its date goes up on the site, and it is sent as a phone notification to everyone who has notifications switched on.'}</p>

      <h2>{ar ? 'تلاقينا إزاي' : 'How to reach us'}</h2>
      <p>{ar
        ? 'من زرار الملاحظات اللي في الموقع: اكتب رسالتك وهتوصل لصاحب الموقع.'
        : 'Use the feedback button on the site: write your message and it reaches the site owner.'}</p>

      {version && <p className="terms-version">{ar ? 'نسخة الشروط: ' : 'Terms version: '}<bdi dir="ltr">{version}</bdi></p>}
    </div>
  );
}
