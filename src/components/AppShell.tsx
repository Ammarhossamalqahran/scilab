import { NavLink, Link, Outlet, useLocation } from 'react-router-dom';
import { useEffect, useState } from 'react';
import { usePreferences } from '../app/PreferencesContext';
import { getAdminSession, clearAdminSession } from '../lib/adminSession';
import { recordVisit, setOwnerFrames, setServerEarned, setServerStreak } from '../data/frames';
import { playerId, reportVisit } from '../lib/leaderboardApi';
import { trySilentOwner } from '../lib/google';
import { adoptServerFrame, adoptOwnerProfile } from '../lib/frameSync';
import { LogoMark } from './LogoMark';
import { FeedbackButton } from './FeedbackButton';
import { InstallButton } from './InstallButton';
import { OfflinePack } from './OfflinePack';
import { OfflineBadge, useOnline } from './OfflineBadge';
import { WelcomeName } from './WelcomeName';
import { ProfileButton } from './ProfileButton';
import { GoogleResultDialog } from './GoogleResultDialog';
import { UpdateNotice } from './UpdateNotice';
import { WinnerInbox } from './WinnerInbox';
import { ReminderBanner } from './ReminderBanner';
import { TermsNotice } from './TermsNotice';
import { DueCards } from './DueCards';
import { pullAndMerge } from '../data/progressSync';

function ThemeGlyph({ theme }: { theme: 'dark' | 'light' }) {
  return theme === 'dark'
    ? <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" /></svg>
    : <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 15.5A8.5 8.5 0 0 1 8.5 3.5 8.5 8.5 0 1 0 20.5 15.5Z" /></svg>;
}

function CompassGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="m15.8 8.2-2.3 5.3-5.3 2.3 2.3-5.3 5.3-2.3Z" /></svg>;
}

function MicroscopeGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m8 3 5 5m-7 1 6-6 3 3-6 6M6 14a5 5 0 1 0 10 0m-7 5h11M13 9l2 2m-2 3h5" /><path d="M6 19h13" /></svg>;
}
function ExamGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h8l1 2h3v14H4V6h3zM9 4V2h6v2M8 11l2 2 5-5M8 17h8" /></svg>;
}
function SchemaGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><circle cx="12" cy="12" r="2" /><path d="m12 3.5-3 6.7m3 0 6.5 3.5M10.5 13l-5 5" /></svg>;
}

function StudyGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="14" height="12" rx="1.5" /><path d="M7 3h13a1 1 0 0 1 1 1v11M7 11h6" /></svg>;
}
function DailyGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="1.5" /><path d="M4 10h16M9 3v4m6-4v4" /></svg>;
}

function CompareGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="8" height="14" rx="1" /><rect x="13" y="5" width="8" height="14" rx="1" /></svg>;
}

function ChallengeGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13" r="8" /><path d="M12 9v4l3 2M9 2h6" /></svg>;
}

function PlanGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="16" height="17" rx="1.5" /><path d="M8 9h8M8 13h8M8 17h5" /></svg>;
}

function GlobeGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.6 4 5.6 4 9s-1.4 6.4-4 9c-2.6-2.6-4-5.6-4-9s1.4-6.4 4-9Z" /></svg>;
}

function OfflineGlyph() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 3 18 18" /><path d="M8.5 15.6a5 5 0 0 1 7 0" /><path d="M5 12.2a10 10 0 0 1 3.4-2.2M19 12.2a10 10 0 0 0-6-2.9" /><path d="M12 19h.01" /></svg>;
}

export function AppShell() {
  const { locale, setLocale, theme, toggleTheme, t } = usePreferences();
  const { pathname } = useLocation();
  const online = useOnline();
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);
  useEffect(() => {
    if (!menuOpen) return;
    const down = (e: Event) => { const t = e.target as Element; if (!t.closest('#main-menu') && !t.closest('.menu-button')) setMenuOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenuOpen(false); };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', key); };
  }, [menuOpen]);
  // The tab shows only after the server confirms the stored session is a live owner session (never just because a value is stored).
  useEffect(() => { recordVisit(); void reportVisit().then((d) => { if (d) { setServerStreak({ streak: d.streak, best: d.best }); setServerEarned(d.earned); } }); void adoptServerFrame(); const again = () => void adoptServerFrame(true); window.addEventListener('scilab-admin-session', again); window.addEventListener('scilab-profile-changed', again); return () => { window.removeEventListener('scilab-admin-session', again); window.removeEventListener('scilab-profile-changed', again); }; }, []); // visit streak for avatar frames
  useEffect(() => { void pullAndMerge(); const again = () => void pullAndMerge(); window.addEventListener('scilab-profile-changed', again); return () => window.removeEventListener('scilab-profile-changed', again); }, []); // sync exam progress for students with a profile
  const [adminLink, setAdminLink] = useState(false);
  const [pending, setPending] = useState(0);
  useEffect(() => {
    const on = () => {
      const session = getAdminSession();
      if (!session) { setAdminLink(false); setOwnerFrames(false); void trySilentOwner(); return; }
      fetch('/api/admin/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session, player: playerId() }) })
        .then((r) => r.json()).then((d: { ok?: boolean; pending?: number; ownerPlayer?: { id?: string; nick?: string; avatar?: string | null; frame?: string | null } | null }) => { if (d.ok === true) { setPending(typeof d.pending === 'number' ? d.pending : 0); setAdminLink(true); setOwnerFrames(true); adoptOwnerProfile(d.ownerPlayer); } else { setAdminLink(false); setOwnerFrames(false); clearAdminSession(); void trySilentOwner(); } })
        .catch(() => { setAdminLink(false); setOwnerFrames(false); });
    };
    on();
    window.addEventListener('scilab-admin-session', on);
    return () => window.removeEventListener('scilab-admin-session', on);
  }, []);

  useEffect(() => {
    if (!adminLink) return;
    const session = getAdminSession();
    if (!session) return;
    fetch('/api/admin/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ session }) })
      .then((r) => r.json()).then((d: { ok?: boolean; pending?: number }) => { if (d.ok === true) setPending(typeof d.pending === 'number' ? d.pending : 0); }).catch(() => {});
  }, [pathname, adminLink]);

  return (
    <div className={`app-shell${online ? '' : ' is-offline'}`}>
      <header className="topbar">
        <Link to="/" className="brand-lockup" aria-label={t('brand')}>
          <LogoMark />
          <span className="brand-copy">
            <span className="brand-name">{t('brand')}</span>
            <span className="brand-subtitle">{t('brandShort')}</span>
          </span>
        </Link>
        {/* Three controls on a phone: the logo, the profile and the menu. Theme, language, install and
            offline moved into the menu, where each has a word next to it instead of a bare icon. */}
        <div className="topbar-tools">
          {!online && <OfflineBadge online={online} />}
          <ProfileButton />
          <button className="icon-button menu-button" aria-label={locale === 'ar' ? 'القائمة' : 'Menu'} aria-expanded={menuOpen} aria-controls="main-menu" onClick={() => setMenuOpen((o) => !o)}>
            <svg viewBox="0 0 24 24" aria-hidden="true">{menuOpen ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}</svg>
          </button>
        </div>
      </header>

      <div className="app-frame">
        <aside className={`sidebar${menuOpen ? ' is-open' : ''}`} id="main-menu">
          <div className="sidebar-caption">{t('subjectLabel')}</div>
          <nav className="main-nav" aria-label="Main navigation">
            <NavLink to="/" end className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <CompassGlyph /><span>{t('navHome')}</span>
            </NavLink>
            <NavLink to="/microscope" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <MicroscopeGlyph /><span>{t('navMicroscope')}</span>
            </NavLink>
            <NavLink to="/exams" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <ExamGlyph /><span>{t('navExams')}</span>
            </NavLink>
            <NavLink to="/schemas" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <SchemaGlyph /><span>{t('navSchemas')}</span>
            </NavLink>
            <NavLink to="/study" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <StudyGlyph /><span>{locale === 'ar' ? 'فلاش كاردز' : 'Flashcards'}</span>
            </NavLink>
            <NavLink to="/plan" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <PlanGlyph /><span>{locale === 'ar' ? 'خطة مذاكرة' : 'Study plan'}</span>
            </NavLink>
            <NavLink to="/daily" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <DailyGlyph /><span>{locale === 'ar' ? 'عينة اليوم' : 'Specimen of the day'}</span>
            </NavLink>
            <NavLink to="/compare" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <CompareGlyph /><span>{locale === 'ar' ? 'مقارنة' : 'Compare'}</span>
            </NavLink>
            <NavLink to="/learn" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <StudyGlyph /><span>{locale === 'ar' ? 'وضع التعلّم' : 'Learn mode'}</span>
            </NavLink>
            <NavLink to="/viva" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <ExamGlyph /><span>{locale === 'ar' ? 'أسئلة فايفا' : 'Viva questions'}</span>
            </NavLink>
            <NavLink to="/body" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <CompassGlyph /><span>{locale === 'ar' ? 'الجسم 3D' : 'Body 3D'}</span>
            </NavLink>
            <NavLink to="/spot" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <ChallengeGlyph /><span>{locale === 'ar' ? 'سبوت تيست' : 'Spot test'}</span>
            </NavLink>
            <NavLink to="/exam" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <ExamGlyph /><span>{locale === 'ar' ? 'امتحانات الكلية' : 'Faculty exams'}</span>
            </NavLink>
            <NavLink to="/challenges" className={({ isActive }) => `nav-item${isActive || pathname.startsWith('/challenge/') || pathname === '/challenge' ? ' is-active' : ''}`}>
              <ChallengeGlyph /><span>{locale === 'ar' ? 'التحديات' : 'Challenges'}</span>
            </NavLink>
            <NavLink to="/download" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
              <GlobeGlyph /><span>{locale === 'ar' ? 'تطبيق أندرويد' : 'Android app'}</span>
            </NavLink>
            {adminLink && (
              <NavLink to="/admin" className={({ isActive }) => `nav-item${isActive ? ' is-active' : ''}`}>
                <ExamGlyph /><span>{locale === 'ar' ? 'لوحة المالك' : 'Admin'}</span>{pending > 0 && <b className="nav-badge" aria-label={locale === 'ar' ? `${pending} منتظر موافقتك` : `${pending} waiting for approval`}>{pending > 99 ? '99+' : pending}</b>}
              </NavLink>
            )}
          </nav>
          {/* Theme, language, install and offline live here now: the header keeps the logo, the profile
              and this menu, so six controls no longer fight over 390px. */}
          <div className="sidebar-settings">
            <div className="sidebar-caption">{locale === 'ar' ? 'إعدادات' : 'SETTINGS'}</div>
            <div className="settings-list">
              <button type="button" className="settings-row" onClick={toggleTheme} aria-pressed={theme === 'dark'}>
                <ThemeGlyph theme={theme} />
                <span>{locale === 'ar' ? 'المظهر' : 'Theme'}</span>
                <b>{theme === 'dark' ? (locale === 'ar' ? 'داكن' : 'Dark') : (locale === 'ar' ? 'فاتح' : 'Light')}</b>
              </button>
              <button type="button" className="settings-row" onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}>
                <GlobeGlyph />
                <span>{locale === 'ar' ? 'اللغة' : 'Language'}</span>
                <b>{locale === 'ar' ? 'العربية' : 'English'}</b>
              </button>
              <InstallButton />
              <OfflinePack />
              <div className={`settings-row settings-status${online ? '' : ' is-offline'}`} role="status" aria-live="polite">
                <OfflineGlyph />
                <span>{locale === 'ar' ? 'الاتصال' : 'Connection'}</span>
                <b>{online ? (locale === 'ar' ? 'متصل' : 'Online') : (locale === 'ar' ? 'أوفلاين' : 'Offline')}</b>
              </div>
            </div>
          </div>
          {/* The note chip used to float over the page and sat on whatever scrolled under it. It lives
              here now: in the drawer on a phone, at the foot of the sidebar on a wide screen, so nothing
              is ever underneath it. */}
          <div className="sidebar-feedback">
            <FeedbackButton onOpen={() => setMenuOpen(false)} />
          </div>
        </aside>
        {/* The daily teaser sits on the pages a student browses. It is not shown on the exams
            and the microscope, where the work needs the whole screen, and CSS hides it again while
            a timed round is running (body.timed-round in src.css). */}
        <main className="main-content">{!pathname.startsWith('/microscope') && !pathname.startsWith('/exams') && <><ReminderBanner /><TermsNotice /></>}{pathname === '/' && <DueCards />}<div key={pathname} className="page-enter"><Outlet /></div></main>
        <WelcomeName />
        <GoogleResultDialog />
        <UpdateNotice />
        <WinnerInbox />
      </div>
    </div>
  );
}
