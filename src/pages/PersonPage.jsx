import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { CheckCircle2, FilterX, Gauge, ListChecks, RotateCcw, UserX, Users } from 'lucide-react';
import { fetchPerson, fetchTeamSprints } from '../lib/api';
import { useApi } from '../lib/useApi';
import { sprintUnit, countOf, PEOPLE_WINDOW_OPTIONS } from '../lib/units';
import { formatPoints } from '../lib/format';
import { ORG_PATH, teamPeoplePath } from '../lib/paths';
import { CARD } from '../lib/uiClasses';
import TeamHeader from '../components/team/TeamHeader';
import StatCard from '../components/ui/StatCard';
import Segmented from '../components/ui/Segmented';
import EmptyState from '../components/ui/EmptyState';
import { PageError } from '../components/ui/PageStatus';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import VelocityChart from '../components/charts/VelocityChart';
import TypeBreakdownBar, { TypeBreakdownList } from '../components/charts/TypeBreakdownBar';
import TicketTable from '../components/team/TicketTable';
import TicketFilters from '../components/team/TicketFilters';
import { useTicketFilters } from '../lib/useTicketFilters';


export default function PersonPage() {
  const { teamId, assignee } = useParams();
  const [windowSize, setWindowSize] = useState('6');
  // The team comes from its own (usually cached) request, so the header and
  // window control stay on screen even when this person has no tickets in the
  // chosen window.
  const teamReq = useApi((opts) => fetchTeamSprints(teamId, opts), [teamId], { cacheKey: `team-sprints:${teamId}` });
  const personReq = useApi(
    (opts) => fetchPerson(teamId, assignee, { ...opts, sprints: windowSize }),
    [teamId, assignee, windowSize],
    { cacheKey: `person:${teamId}:${assignee}:${windowSize}`, refreshOn: 'data' }
  );
  const filters = useTicketFilters(personReq.data?.person.tickets ?? []);

  const team = teamReq.data?.team ?? personReq.data?.team;
  if (!team) {
    if (teamReq.loading) return <DashboardSkeleton label={`Loading ${assignee}`} />;
    return (
      <PageError
        error={teamReq.error}
        onRetry={teamReq.reload}
        notFound={{ icon: Users, title: 'Team not found', message: 'It may have been renamed or deleted.', ctaLabel: 'Back to overview', ctaTo: ORG_PATH }}
      />
    );
  }

  const unit = sprintUnit(team.sprintType);
  const noTicketsInWindow = personReq.error?.status === 404;
  const person = personReq.data?.person;

  const windowControl = (
    <Segmented
      label={`Last N ${unit.many}`}
      value={windowSize}
      onChange={setWindowSize}
      options={PEOPLE_WINDOW_OPTIONS.map((o) => ({ value: o, label: `Last ${o}` }))}
    />
  );

  return (
    <div className="space-y-6">
      <TeamHeader
        team={team}
        crumbs={[{ label: 'People', to: teamPeoplePath(team.id) }, { label: assignee }]}
        actions={windowControl}
      />

      <div>
        <h2 className="text-lg font-semibold tracking-tight text-white">{assignee}</h2>
        {person && (
          <p className="mt-0.5 text-sm text-zinc-500">
            Active in {person.activeSprints} of the last {countOf(personReq.data.window, unit)}
          </p>
        )}
      </div>

      {noTicketsInWindow ? (
        <EmptyState
          icon={UserX}
          title={`No tickets in the last ${countOf(Number(windowSize), unit)}`}
          message={`${assignee} has no assigned tickets in this window. Try a longer window, or check the spelling matches the assignee name in your data.`}
          action={
            windowSize !== '12' ? (
              <button onClick={() => setWindowSize('12')} className="text-sm text-zinc-300 underline underline-offset-2 hover:text-white">
                Show the last 12
              </button>
            ) : null
          }
          ctaLabel="Back to people"
          ctaTo={teamPeoplePath(team.id)}
        />
      ) : !person ? (
        personReq.loading ? (
          <DashboardSkeleton label={`Loading ${assignee}`} />
        ) : (
          <PageError error={personReq.error} onRetry={personReq.reload} />
        )
      ) : (
        <PersonDetail person={person} team={team} unit={unit} filters={filters} refreshing={personReq.refreshing} />
      )}
    </div>
  );
}

function PersonDetail({ person, team, unit, filters, refreshing }) {
  const chartData = person.history.map((h) => ({ sprintId: h.sprintId, sprint: h.sprint, committed: h.assigned, completed: h.completed }));
  return (
    <div className={`space-y-6 transition-opacity duration-200 ${refreshing ? 'opacity-60' : ''}`}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Completed" value={formatPoints(person.completedPoints)} icon={CheckCircle2} style={{ '--stagger': 0 }} />
        <StatCard
          label={`Avg / active ${unit.one}`}
          value={formatPoints(person.avgCompletedPerSprint)}
          icon={Gauge}
          detail={`Over ${countOf(person.activeSprints, unit)} with tickets`}
          style={{ '--stagger': 1 }}
        />
        <StatCard label="Tickets" value={person.ticketCount} icon={ListChecks} detail={`${formatPoints(person.assignedPoints)} assigned`} style={{ '--stagger': 2 }} />
        <StatCard
          label="Carried / dropped"
          value={person.carryoverCount}
          icon={RotateCcw}
          detail={`${person.carriedOverCount} carried over · ${person.droppedCount} dropped`}
          style={{ '--stagger': 3 }}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <VelocityChart
            sprints={chartData}
            title="Points over time"
            description={`Assigned vs. completed points per ${unit.one}.`}
            committedName="Assigned"
            completedName="Completed"
            showShortfall={false}
            height={240}
          />
        </div>
        <section className={`${CARD} p-5 animate-rise`}>
          <h3 className="text-[13px] font-semibold text-white">Completed work by type</h3>
          {person.completedPoints > 0 ? (
            <>
              <div className="mt-4">
                <TypeBreakdownBar breakdown={person.typeBreakdown} height={8} />
              </div>
              <div className="mt-3">
                <TypeBreakdownList breakdown={person.typeBreakdown} />
              </div>
            </>
          ) : (
            <p className="mt-3 text-sm text-zinc-500">Nothing completed in this window yet, so there's no mix to show.</p>
          )}
        </section>
      </div>

      <section className="space-y-3" aria-labelledby="person-tickets-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 id="person-tickets-heading" className="text-[13px] font-semibold text-white">
            Tickets
          </h3>
          <TicketFilters filters={filters} />
        </div>
        <TicketTable
          tickets={filters.filtered}
          teamId={team.id}
          showSprint
          hideAssignee
          sprintType={team.sprintType}
          empty={
            <EmptyState
              compact
              icon={FilterX}
              title="No tickets match these filters"
              action={
                <button onClick={filters.reset} className="text-sm text-zinc-400 underline underline-offset-2 hover:text-white">
                  Clear filters
                </button>
              }
            />
          }
        />
      </section>
    </div>
  );
}
