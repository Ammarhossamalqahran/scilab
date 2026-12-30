import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePreferences } from '../app/PreferencesContext';
import { onFailure, type Failure } from '../lib/failure';
import { startGoogle } from '../lib/google';

// One screen for every way the app can fail: a crash, a wrong link, a lost connection, a browser
// without WebGL, or an API answer that came back with a real HTTP status. Each cause keeps its own
// one-line explanation; the buttons are the same everywhere.
type Kind = 'notFound' | 'schemaMissing' | 'crash' | 'offline' | 'webgl' | 'http' | 'signin';

type Copy = { code: string; ar: { title: string; text: string }; en: { title: string; text: string } };

const copy: Record<Exclude<Kind, 'http' | 'signin'>, Copy> = {
  notFound: {
    code: '404',
    ar: { title: 'الصفحة مش موجودة', text: 'الصفحة دي مش موجودة أو اللينك غلط. ارجع للمعمل واختار قسم.' },
    en: { title: 'Page not found', text: 'This page does not exist or the link is wrong. Go back to the lab and pick a section.' },
  },
  schemaMissing: {
    code: '404',
    ar: { title: 'الرسم مش موجود', text: 'مفيش رسم للمذاكرة بالرابط ده. افتح القايمة الكاملة واختار رسم.' },
    en: { title: 'Diagram not found', text: 'There is no study diagram with this link. Open the full list and choose one.' },
  },
  crash: {
    code: '500',
    ar: { title: 'حصلت مشكلة', text: 'الصفحة وقعت في خطأ غير متوقع. جرّب تاني، أو ارجع للرئيسية. إعداداتك محفوظة.' },
    en: { title: 'Something went wrong', text: 'The page hit an unexpected error. Try again, or go back home. Your saved settings are safe.' },
  },
  offline: {
    code: '!',
    ar: { title: 'مفيش اتصال', text: 'النت واقف عندك، فالصفحة مش عارفة تجيب اللي محتاجاه. اتأكد من الاتصال وجرّب تاني.' },
    en: { title: 'No connection', text: 'You are offline, so the page could not get what it needs. Check your connection and try again.' },
  },
  webgl: {
    code: '3D',
    ar: { title: 'المتصفح مش بيدعم العرض 3D', text: 'المتصفح ده مش شغّال عليه WebGL، فجسم الإنسان 3D مش هيفتح عليه. جرّب متصفح تاني أو افتح الصفحة من الكمبيوتر.' },
    en: { title: 'This browser cannot show 3D', text: 'WebGL is not available in this browser, so the 3D body cannot open. Try another browser or open the page on a computer.' },
  },
};

// The status the server actually answered with. No code is invented: a request that never
// reached the server is the offline screen above.
function httpCopy(status: number): Copy {
  const known: Record<number, { ar: string; en: string }> = {
    400: { ar: 'الطلب مش مظبوط. جرّب تاني.', en: 'The request was not valid. Try again.' },
    401: { ar: 'لازم تسجل دخول الأول.', en: 'You need to sign in first.' },
    403: { ar: 'مش مسموح لك بالحاجة دي.', en: 'You are not allowed to do this.' },
    404: { ar: 'الحاجة دي مش موجودة أو اللينك غلط.', en: 'This is not here, or the link is wrong.' },
    429: { ar: 'كتير أوي. استنى شوية وجرّب تاني.', en: 'Too many tries. Wait a bit and try again.' },
    500: { ar: 'مشكلة عندنا إحنا مش عندك. جرّب تاني بعد شوية.', en: 'That is on us, not on you. Try again in a bit.' },
  };
  const line = known[status];
  const server = status >= 500;
  return {
    code: String(status),
    ar: {
      title: line ? (status === 429 ? 'كتير أوي' : status === 401 ? 'لازم تسجيل دخول' : status === 403 ? 'مش مسموح' : status === 404 ? 'مش موجود' : server ? 'مشكلة عندنا' : 'طلب مرفوض') : server ? 'مشكلة في السيرفر' : 'طلب مرفوض',
      text: line ? line.ar : server ? 'السيرفر وقع وهو بيرد على الطلب. جرّب تاني بعد شوية.' : 'الطلب اترفض من السيرفر. جرّب تاني، ولو فضلت المشكلة ارجع للرئيسية.',
    },
    en: {
      title: line ? (status === 429 ? 'Too many tries' : status === 401 ? 'Sign in first' : status === 403 ? 'Not allowed' : status === 404 ? 'Not found' : server ? 'On our side' : 'Request refused') : server ? 'Server problem' : 'Request refused',
      text: line ? line.en : server ? 'The server failed while answering. Try again in a bit.' : 'The server refused the request. Try again, and go back home if it keeps happening.',
    },
  };
}

export function ErrorScreen({ kind, status }: { kind: Kind; status?: number }) {
  const { locale } = usePreferences();
  const c: Copy = kind === 'http' ? httpCopy(status ?? 500) : copy[kind === 'signin' ? 'offline' : kind];
  const text = c[locale];
  useEffect(() => { document.title = `${c.code} | مجهرك`; }, [c.code]);
  return (
    <div className="page error-screen" role="alert">
      <div className="error-code" aria-hidden="true">{c.code}</div>
      <h1 className="error-title">{text.title}</h1>
      <p className="error-text">{text.text}</p>
      <div className="error-actions">
        <button type="button" className="button button-primary" onClick={() => window.location.reload()}>{locale === 'ar' ? 'جرّب تاني' : 'Try again'}</button>
        <Link to="/" className="button button-outline">{locale === 'ar' ? 'الرئيسية' : 'Home'}</Link>
      </div>
    </div>
  );
}

// A crash anywhere below this shows the screen instead of an empty page.
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error, info: ErrorInfo) { console.error('Mijharak error', error, info.componentStack); }
  render() { return this.state.failed ? <ErrorScreen kind="crash" /> : this.props.children; }
}

// Catches the failures that are not throws: a dropped connection, or an API answer with a real
// 4xx/5xx reported through lib/failure. Going back online clears the offline screen.
// Losing the connection on its own does not replace the app: the site keeps an offline pack so the
// student can carry on reading what is saved, and the header badge says the connection is gone
// (components/OfflineBadge.tsx). Only a request that could not be served shows the offline screen.
// The site now asks everyone to sign in, so this is the first screen most visitors see rather than a failure.
// Same visual language as the error screens, with the two doors the site actually has.
function SignInScreen() {
  const { locale } = usePreferences();
  const ar = locale === 'ar';
  return (
    <div className="error-screen">
      <div className="eyebrow">{ar ? 'الدخول' : 'SIGN IN'}</div>
      <h1 className="error-title">{ar ? 'ادخل الأول عشان تكمّل' : 'Sign in to continue'}</h1>
      <p className="error-text">{ar
        ? 'المعمل بقى بيسأل عن حساب عشان يحفظ نتايجك وتقدمك. ادخل بجوجل أو بحساب الجامعة، وكل حاجة هتفضل زي ما هي.'
        : 'The lab now asks for an account so your scores and progress are kept. Sign in with Google or your university account; everything else stays the same.'}</p>
      <div className="error-actions">
        <button type="button" className="button button-primary" onClick={() => void startGoogle('signin')}>{ar ? 'دخول بجوجل' : 'Sign in with Google'}</button>
        <Link className="button" to="/auth/ms">{ar ? 'حساب الجامعة (مايكروسوفت)' : 'University account (Microsoft)'}</Link>
      </div>
    </div>
  );
}

export function FailureGate({ children }: { children: ReactNode }) {
  const [failure, setFailure] = useState<Failure | null>(null);
  useEffect(() => {
    const off = onFailure(setFailure);
    const online = () => setFailure((f) => (f && f.kind === 'offline' ? null : f));
    window.addEventListener('online', online);
    return () => { off(); window.removeEventListener('online', online); };
  }, []);
  if (!failure) return <>{children}</>;
  if (failure.kind === 'signin') return <SignInScreen />;
  return <ErrorScreen kind={failure.kind} status={failure.kind === 'http' ? failure.status : undefined} />;
}
