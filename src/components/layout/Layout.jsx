import { Suspense } from 'react';
import { NavLink, Outlet, useLocation, useParams, Link } from 'react-router-dom';
import { Activity } from 'lucide-react';
import AlertBell from '../alerts/AlertBell';
import TeamSwitcher from './TeamSwitcher';
import { fetchOrgAlerts, fetchTeams } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { ORG_PATH, UPLOAD_PATH } from '../../lib/paths';

const navLinkClass = ({ isActive }) =>
  `rounded px-2.5 py-1 text-[13px] font-medium transition-colors duration-150 ${
    isActive ? 'bg-white/10 text-white' : 'text-zinc-400 hover:text-white'
  }`;

export default function Layout() {
  const location = useLocation();
  const { teamId } = useParams();
  // Both are conveniences for the nav: a failed fetch just means an empty
  // switcher; pages show their own errors.
  const { data: teams } = useApi(fetchTeams, [], { cacheKey: 'teams', refreshOn: 'data' });
  const { data: alertFeed } = useApi(fetchOrgAlerts, [], { cacheKey: 'org-alerts', refreshOn: 'alerts' });

  return (
    <div className="min-h-screen bg-black">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-white focus:px-3 focus:py-1.5 focus:text-sm focus:text-black"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-20 border-b border-white/10 bg-black/75 backdrop-blur-md">
        <div className="mx-auto flex h-12 max-w-6xl items-center gap-3 px-4 sm:gap-4 sm:px-6">
          <Link to={ORG_PATH} className="flex shrink-0 items-center gap-2" aria-label="Sprint Health overview">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-white">
              <Activity className="h-3.5 w-3.5 text-black" strokeWidth={2.5} aria-hidden="true" />
            </span>
            <span className="hidden text-[13px] font-semibold tracking-tight text-white sm:inline">Sprint Health</span>
          </Link>
          <span className="hidden h-4 w-px bg-white/10 sm:block" aria-hidden="true" />

          <nav className="flex items-center gap-1" aria-label="Main">
            <NavLink to={ORG_PATH} end className={navLinkClass}>
              Overview
            </NavLink>
            <NavLink to={UPLOAD_PATH} className={navLinkClass}>
              Upload
            </NavLink>
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-2">
            <TeamSwitcher teams={teams || []} alerts={alertFeed?.alerts} currentTeamId={teamId} />
            <AlertBell />
          </div>
        </div>
      </header>

      <main id="main" key={location.pathname} className="mx-auto max-w-6xl px-4 pb-20 pt-8 sm:px-6">
        <Suspense fallback={null}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}
