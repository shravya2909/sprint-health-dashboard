import { lazy } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/layout/Layout';
import EmptyState from './components/ui/EmptyState';
import { ORG_PATH } from './lib/paths';

// Route-level code splitting: pages (and Recharts with them) load when first
// visited, so no single page pays for all of them. Layout holds the Suspense
// boundary, so the nav stays put while a page loads.
const OrgRollupPage = lazy(() => import('./pages/OrgRollupPage'));
const UploadPage = lazy(() => import('./pages/UploadPage'));
const TeamDashboardPage = lazy(() => import('./pages/TeamDashboardPage'));
const SprintDrilldownPage = lazy(() => import('./pages/SprintDrilldownPage'));
const TeamPeoplePage = lazy(() => import('./pages/TeamPeoplePage'));
const PersonPage = lazy(() => import('./pages/PersonPage'));
const TeamSettingsPage = lazy(() => import('./pages/TeamSettingsPage'));

function NotFound() {
  return <EmptyState title="Page not found" message="That address doesn't match anything here." ctaLabel="Back to overview" ctaTo={ORG_PATH} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<OrgRollupPage />} />
          <Route path="upload" element={<UploadPage />} />
          <Route path="team/:teamId" element={<TeamDashboardPage />} />
          <Route path="team/:teamId/sprint/:sprintId" element={<SprintDrilldownPage />} />
          <Route path="team/:teamId/people" element={<TeamPeoplePage />} />
          <Route path="team/:teamId/people/:assignee" element={<PersonPage />} />
          <Route path="team/:teamId/settings" element={<TeamSettingsPage />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
