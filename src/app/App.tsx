import { lazy, Suspense, type ReactElement } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ErrorScreen } from '../components/ErrorScreen';
import { RouteTitle } from './RouteTitle';
import { PageTracker } from './PageTracker';
import { AppShell } from '../components/AppShell';
import { MaintenanceGate } from '../components/MaintenanceGate';
import { HomePage } from '../pages/HomePage';

// The home page ships in the entry because it is the first thing a student sees. Everything else
// is its own chunk: opening the microscope should not download the exam room, and the other way
// round. Same routes, same behaviour, a much smaller first load.
const MsComingPage = lazy(() => import('../pages/MsComingPage').then((m) => ({ default: m.MsComingPage })));
const PrivacyPage = lazy(() => import('../pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const TermsPage = lazy(() => import('../pages/TermsPage').then((m) => ({ default: m.TermsPage })));
const DownloadPage = lazy(() => import('../pages/DownloadPage').then((m) => ({ default: m.DownloadPage })));
const MicroscopePage = lazy(() => import('../pages/MicroscopePage').then((m) => ({ default: m.MicroscopePage })));
const SpecimenPage = lazy(() => import('../pages/SpecimenPage').then((m) => ({ default: m.SpecimenPage })));
const ExamPage = lazy(() => import('../pages/ExamPage').then((m) => ({ default: m.ExamPage })));
const StudyPage = lazy(() => import('../pages/StudyPage').then((m) => ({ default: m.StudyPage })));
const DailyPage = lazy(() => import('../pages/DailyPage').then((m) => ({ default: m.DailyPage })));
const ChallengePage = lazy(() => import('../pages/ChallengePage').then((m) => ({ default: m.ChallengePage })));
const ChallengesPage = lazy(() => import('../pages/ChallengesPage').then((m) => ({ default: m.ChallengesPage })));
const TrueFalsePage = lazy(() => import('../pages/TrueFalsePage').then((m) => ({ default: m.TrueFalsePage })));
const SurvivalPage = lazy(() => import('../pages/SurvivalPage').then((m) => ({ default: m.SurvivalPage })));
const DepartmentPage = lazy(() => import('../pages/DepartmentPage').then((m) => ({ default: m.DepartmentPage })));
const SpotPage = lazy(() => import('../pages/SpotPage').then((m) => ({ default: m.SpotPage })));
const SchemasPage = lazy(() => import('../pages/SchemasPage').then((m) => ({ default: m.SchemasPage })));
const SchemaStudyPage = lazy(() => import('../pages/SchemaStudyPage').then((m) => ({ default: m.SchemaStudyPage })));
const ComparePage = lazy(() => import('../pages/ComparePage').then((m) => ({ default: m.ComparePage })));
const AdminPage = lazy(() => import('../pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const PlanPage = lazy(() => import('../pages/PlanPage').then((m) => ({ default: m.PlanPage })));
const FramesPage = lazy(() => import('../pages/FramesPage').then((m) => ({ default: m.FramesPage })));
const VivaPage = lazy(() => import('../pages/VivaPage').then((m) => ({ default: m.VivaPage })));
const LearnPage = lazy(() => import('../pages/LearnPage').then((m) => ({ default: m.LearnPage })));
const NoteQuizPage = lazy(() => import('../pages/NoteQuizPage').then((m) => ({ default: m.NoteQuizPage })));
const BodyPage = lazy(() => import('../pages/BodyPage').then((m) => ({ default: m.BodyPage })));
const SyllabusPathPage = lazy(() => import('../pages/SyllabusPathPage').then((m) => ({ default: m.SyllabusPathPage })));
const MockPage = lazy(() => import('../pages/MockPage').then((m) => ({ default: m.MockPage })));
const ExamHubPage = lazy(() => import('../pages/ExamHubPage').then((m) => ({ default: m.ExamHubPage })));

const wait = (page: ReactElement) => <Suspense fallback={null}>{page}</Suspense>;

export function App() {
  return (
    <MaintenanceGate>
    <RouteTitle />
      <PageTracker />
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="microscope" element={wait(<MicroscopePage />)} />
        <Route path="specimen/:specimenId" element={wait(<SpecimenPage />)} />
        <Route path="exams" element={wait(<ExamPage />)} />
        <Route path="study" element={wait(<StudyPage />)} />
        <Route path="plan" element={wait(<PlanPage />)} />
        <Route path="privacy" element={wait(<PrivacyPage />)} />
        <Route path="terms" element={wait(<TermsPage />)} />
        <Route path="download" element={wait(<DownloadPage />)} />
        <Route path="auth/ms" element={wait(<MsComingPage />)} />
        <Route path="path" element={wait(<SyllabusPathPage />)} />
        <Route path="daily" element={wait(<DailyPage />)} />
        <Route path="compare" element={wait(<ComparePage />)} />
        <Route path="frames" element={wait(<FramesPage />)} />
        <Route path="body" element={wait(<BodyPage />)} />
        <Route path="learn" element={wait(<LearnPage />)} />
        <Route path="viva" element={wait(<VivaPage />)} />
        <Route path="spot" element={wait(<SpotPage />)} />
        <Route path="mock" element={wait(<MockPage />)} />
        <Route path="exam" element={wait(<ExamHubPage />)} />
        <Route path="notes-quiz" element={wait(<NoteQuizPage />)} />
        <Route path="challenges" element={wait(<ChallengesPage />)} />
        <Route path="challenge" element={wait(<ChallengePage />)} />
        <Route path="challenge/true-false" element={wait(<TrueFalsePage />)} />
        <Route path="challenge/survival" element={wait(<SurvivalPage />)} />
        <Route path="challenge/department" element={wait(<DepartmentPage />)} />
        <Route path="admin" element={wait(<AdminPage />)} />
        <Route path="schemas" element={wait(<SchemasPage />)} />
        <Route path="schemas/:diagramId" element={wait(<SchemaStudyPage />)} />
        <Route path="*" element={<ErrorScreen kind="notFound" />} />
      </Route>
    </Routes>
    </MaintenanceGate>
  );
}
