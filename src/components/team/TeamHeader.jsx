import { NavLink } from 'react-router-dom';
import PageHeader from '../ui/PageHeader';
import { SprintTypeBadge, SyncBadge } from '../ui/Badge';
import { ORG_PATH, teamPath, teamPeoplePath, teamSettingsPath } from '../../lib/paths';

const tabClass = ({ isActive }) =>
  `-mb-px border-b-2 px-0.5 pb-2.5 text-[13px] font-medium transition-colors duration-150 ${
    isActive ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-200'
  }`;

// Header shared by every team page: breadcrumb (Org › Team › …crumbs), team
// name with its way of working and sync source, and the section tabs.
//
// crumbs: extra breadcrumb items after the team (e.g. [{ label: 'Settings' }]).
export default function TeamHeader({ team, crumbs = [], description, actions }) {
  const onOverview = crumbs.length === 0;
  return (
    <PageHeader
      breadcrumb={[{ label: 'Overview', to: ORG_PATH }, { label: team.name, to: onOverview ? undefined : teamPath(team.id) }, ...crumbs]}
      title={team.name}
      badges={
        <>
          <SprintTypeBadge sprintType={team.sprintType} cadenceDays={team.sprintCadenceDays} />
          <SyncBadge provider={team.syncProvider} />
        </>
      }
      description={description}
      actions={actions}
      tabs={
        <nav className="mt-5 flex gap-6 border-b border-white/10" aria-label="Team sections">
          <NavLink to={teamPath(team.id)} end className={tabClass}>
            Dashboard
          </NavLink>
          <NavLink to={teamPeoplePath(team.id)} className={tabClass}>
            People
          </NavLink>
          <NavLink to={teamSettingsPath(team.id)} className={tabClass}>
            Settings
          </NavLink>
        </nav>
      }
    />
  );
}
