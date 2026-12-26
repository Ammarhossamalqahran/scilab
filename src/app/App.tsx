import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { ErrorScreen } from '../components/ErrorScreen';
import { RouteTitle } from './RouteTitle';
import { Splash } from '../components/Splash';
import { AppShell } from '../components/AppShell';
import { HomePage } from '../pages/HomePage';
import { MicroscopePage } from '../pages/MicroscopePage';
import { SpecimenPage } from '../pages/SpecimenPage';
import { ExamPage } from '../pages/ExamPage';
import { StudyPage } from '../pages/StudyPage';
import { DailyPage } from '../pages/DailyPage';
import { ChallengePage } from '../pages/ChallengePage';
import { ChallengesPage } from '../pages/ChallengesPage';
import { TrueFalsePage } from '../pages/TrueFalsePage';
import { SurvivalPage } from '../pages/SurvivalPage';
import { DepartmentPage } from '../pages/DepartmentPage';
import { SpotPage } from '../pages/SpotPage';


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

export function App() {
  return (
    <>
    <Splash />
    <RouteTitle />
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="microscope" element={<MicroscopePage />} />
        <Route path="specimen/:specimenId" element={<SpecimenPage />} />
        <Route path="exams" element={<ExamPage />} />
        <Route path="study" element={<StudyPage />} />
        <Route path="plan" element={<Suspense fallback={null}><PlanPage /></Suspense>} />
        <Route path="path" element={<Suspense fallback={null}><SyllabusPathPage /></Suspense>} />
        <Route path="daily" element={<DailyPage />} />
        <Route path="compare" element={<Suspense fallback={null}><ComparePage /></Suspense>} />
        <Route path="frames" element={<Suspense fallback={null}><FramesPage /></Suspense>} />
        <Route path="body" element={<Suspense fallback={null}><BodyPage /></Suspense>} />
        <Route path="learn" element={<Suspense fallback={null}><LearnPage /></Suspense>} />
        <Route path="viva" element={<Suspense fallback={null}><VivaPage /></Suspense>} />
        <Route path="spot" element={<SpotPage />} />
        <Route path="mock" element={<Suspense fallback={null}><MockPage /></Suspense>} />
        <Route path="exam" element={<Suspense fallback={null}><ExamHubPage /></Suspense>} />
        <Route path="notes-quiz" element={<Suspense fallback={null}><NoteQuizPage /></Suspense>} />
        <Route path="challenges" element={<ChallengesPage />} />
        <Route path="challenge" element={<ChallengePage />} />
        <Route path="challenge/true-false" element={<TrueFalsePage />} />
        <Route path="challenge/survival" element={<SurvivalPage />} />
        <Route path="challenge/department" element={<DepartmentPage />} />
        <Route path="admin" element={<Suspense fallback={null}><AdminPage /></Suspense>} />
        <Route path="schemas" element={<Suspense fallback={null}><SchemasPage /></Suspense>} />
        <Route path="schemas/:diagramId" element={<Suspense fallback={null}><SchemaStudyPage /></Suspense>} />
        <Route path="*" element={<ErrorScreen kind="notFound" />} />
      </Route>
    </Routes>
    </>
  );
}
