import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { UserX, Users } from 'lucide-react';
import { fetchTeamPeople } from '../lib/api';
import { useApi } from '../lib/useApi';
import { sprintUnit, countOf, PEOPLE_WINDOW_OPTIONS } from '../lib/units';
import { ORG_PATH, UPLOAD_PATH } from '../lib/paths';
import TeamHeader from '../components/team/TeamHeader';
import PersonCard from '../components/team/PersonCard';
import { TypeLegend } from '../components/charts/TypeBreakdownBar';
import Segmented from '../components/ui/Segmented';
import Select from '../components/ui/Select';
import EmptyState from '../components/ui/EmptyState';
import { PageError } from '../components/ui/PageStatus';
import { GridSkeleton } from '../components/ui/Skeleton';


const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

// Alphabetical by default: this is a workload view, not a leaderboard. The
// numeric sorts are there for finding someone overloaded, not for ranking.
const SORTS = {
  name: { label: 'Name', compare: (a, b) => nameCollator.compare(a.name, b.name) },
  tickets: { label: 'Most tickets', compare: (a, b) => b.ticketCount - a.ticketCount },
  carryover: { label: 'Most carried / dropped', compare: (a, b) => b.carryoverCount - a.carryoverCount },
};

export default function TeamPeoplePage() {
  const { teamId } = useParams();
  const [windowSize, setWindowSize] = useState('6');
  const [sortKey, setSortKey] = useState('name');
  const { data, error, loading, refreshing, reload } = useApi(
    (opts) => fetchTeamPeople(teamId, { ...opts, sprints: windowSize }),
    [teamId, windowSize],
    { cacheKey: `people:${teamId}:${windowSize}`, refreshOn: 'data' }
  );

  if (!data) {
    if (loading) return <GridSkeleton label="Loading people" />;
    return (
      <PageError
        error={error}
        onRetry={reload}
        notFound={{ icon: Users, title: 'Team not found', message: 'It may have been renamed or deleted.', ctaLabel: 'Back to overview', ctaTo: ORG_PATH }}
      />
    );
  }

  const { team, people, window } = data;
  const unit = sprintUnit(team.sprintType);
  const sorted = [...people].sort((a, b) => SORTS[sortKey].compare(a, b) || SORTS.name.compare(a, b));

  return (
    <div className="space-y-6">
      <TeamHeader team={team} crumbs={[{ label: 'People' }]} />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <p className="max-w-xl text-sm leading-relaxed text-zinc-500">
          How assigned work was spread over the last {countOf(window, unit)}. Averages only count the {unit.many} each person had
          tickets in, and unassigned tickets aren't shown.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <Segmented
            label={`Last N ${unit.many}`}
            value={windowSize}
            onChange={setWindowSize}
            options={PEOPLE_WINDOW_OPTIONS.map((o) => ({ value: o, label: `Last ${o}` }))}
          />
          <Select
            label="Sort"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value)}
            options={Object.entries(SORTS).map(([value, s]) => ({ value, label: s.label }))}
          />
        </div>
      </div>

      {people.length === 0 ? (
        <EmptyState
          icon={UserX}
          title="No one's assigned in this window"
          message={`None of this team's tickets in the last ${countOf(window, unit)} have an assignee. Map an Assignee column when you import, or widen the window.`}
          ctaLabel="Import with assignees"
          ctaTo={UPLOAD_PATH}
        />
      ) : (
        <div className={`space-y-3 transition-opacity duration-200 ${refreshing ? 'opacity-60' : ''}`}>
          <TypeLegend />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {sorted.map((person, i) => (
              <PersonCard key={person.name} teamId={team.id} person={person} unit={unit} style={{ '--stagger': Math.min(i, 8) }} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
