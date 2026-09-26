import { useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CalendarX, ChevronLeft, ChevronRight, FilterX, Inbox } from 'lucide-react';
import { fetchSprint, fetchTeamSprints, updateSprint } from '../lib/api';
import { useApi } from '../lib/useApi';
import { completionRateTone } from '../lib/thresholds';
import { toneClasses } from '../lib/tone';
import { formatDateRange, sprintLabel, sprintTitle, sprintUnit } from '../lib/units';
import { endsInLabel, formatNumber, formatPct, plural } from '../lib/format';
import { CARD, EYEBROW } from '../lib/uiClasses';
import { ORG_PATH, sprintPath, teamPath } from '../lib/paths';
import PageHeader from '../components/ui/PageHeader';
import { PhaseBadge, SprintTypeBadge, SyncBadge } from '../components/ui/Badge';
import EmptyState from '../components/ui/EmptyState';
import Kbd from '../components/ui/Kbd';
import { PageError } from '../components/ui/PageStatus';
import { DrilldownSkeleton } from '../components/ui/Skeleton';
import StatusBar from '../components/charts/StatusBar';
import SprintGoalCard from '../components/team/SprintGoalCard';
import AiSummaryCard from '../components/team/AiSummaryCard';
import TicketTable from '../components/team/TicketTable';
import TicketFilters from '../components/team/TicketFilters';
import { useTicketFilters } from '../lib/useTicketFilters';

// One sprint's outcome at a glance: completion, where the committed points
// went, and the counts behind it.
function SprintSummary({ stats, unit }) {
  const partial = stats.inProgress;
  const tone = partial || stats.ticketCount === 0 ? 'neutral' : completionRateTone(stats.completionPct);
  const cells = [
    { label: 'Committed', value: `${formatNumber(stats.committed)}`, unit: 'pts' },
    { label: 'Completed', value: `${formatNumber(stats.completed)}`, unit: 'pts' },
    { label: 'Carried over', value: stats.carriedOverCount, unit: `· ${formatNumber(stats.carriedOverPoints)} pts` },
    { label: 'Dropped', value: stats.droppedCount, unit: `· ${formatNumber(stats.droppedPoints)} pts` },
  ];
  return (
    <section className={`${CARD} p-5 animate-rise`} aria-label={`${unit.One} summary`}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={EYEBROW}>{partial ? 'Completed so far' : 'Completion'}</p>
          <p className={`mt-2 text-4xl font-semibold leading-none tracking-tight tabular ${tone === 'neutral' ? 'text-white' : toneClasses(tone).text}`}>
            {formatPct(stats.ticketCount > 0 ? stats.completionPct : null)}
          </p>
          <p className="mt-2 text-sm text-zinc-500">
            {formatNumber(stats.completed)} of {formatNumber(stats.committed)} committed points across {plural(stats.ticketCount, 'ticket')}
          </p>
        </div>
        {partial && (
          <p className="max-w-xs text-xs leading-relaxed text-zinc-500">
            This {unit.one} is still running, so these numbers will change. It's left out of averages and trends until it ends.
          </p>
        )}
      </div>
      <div className="mt-5">
        <StatusBar points={{ done: stats.completed, carried_over: stats.carriedOverPoints, dropped: stats.droppedPoints }} />
      </div>
      <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/5 pt-4 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.label}>
            <dt className={EYEBROW}>{c.label}</dt>
            <dd className="mt-1 text-lg font-semibold tabular text-white">
              {c.value} <span className="text-xs font-normal text-zinc-500">{c.unit}</span>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

// Previous / next sprint links, plus [ and ] as shortcuts.
function SprintPager({ teamId, sprintId }) {
  const navigate = useNavigate();
  // Usually already cached from the team dashboard.
  const { data } = useApi((opts) => fetchTeamSprints(teamId, opts), [teamId], { cacheKey: `team-sprints:${teamId}` });
  const list = (data?.sprints || []).filter((s) => !s.upcoming);
  const i = list.findIndex((s) => s.sprintId === sprintId);
  const prev = i > 0 ? list[i - 1] : null;
  const next = i >= 0 && i < list.length - 1 ? list[i + 1] : null;

  useEffect(() => {
    function onKeyDown(e) {
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '[' && prev) navigate(sprintPath(teamId, prev.sprintId));
      if (e.key === ']' && next) navigate(sprintPath(teamId, next.sprintId));
    }
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [prev, next, teamId, navigate]);

  if (i < 0) return null;
  const btn =
    'inline-flex h-8 items-center gap-1 rounded border border-white/10 px-2 text-[13px] text-zinc-400 transition-colors hover:border-white/20 hover:text-white';
  const off = 'inline-flex h-8 items-center gap-1 rounded border border-white/5 px-2 text-[13px] text-zinc-700';
  return (
    <nav className="flex items-center gap-1.5" aria-label="Other sprints">
      {prev ? (
        <Link to={sprintPath(teamId, prev.sprintId)} className={btn} title={`Previous: ${sprintLabel(prev.sprint)} ([)`}>
          <ChevronLeft className="h-3.5 w-3.5" />
          <span className="hidden max-w-[9rem] truncate sm:inline">{sprintLabel(prev.sprint)}</span>
        </Link>
      ) : (
        <span className={off} aria-hidden="true">
          <ChevronLeft className="h-3.5 w-3.5" />
        </span>
      )}
      <span className="hidden items-center gap-0.5 md:flex" aria-hidden="true">
        <Kbd>[</Kbd>
        <Kbd>]</Kbd>
      </span>
      {next ? (
        <Link to={sprintPath(teamId, next.sprintId)} className={btn} title={`Next: ${sprintLabel(next.sprint)} (])`}>
          <span className="hidden max-w-[9rem] truncate sm:inline">{sprintLabel(next.sprint)}</span>
          <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      ) : (
        <span className={off} aria-hidden="true">
          <ChevronRight className="h-3.5 w-3.5" />
        </span>
      )}
    </nav>
  );
}

export default function SprintDrilldownPage() {
  const { teamId, sprintId } = useParams();
  const { data, error, loading, reload, setData } = useApi((opts) => fetchSprint(sprintId, opts), [sprintId], {
    cacheKey: `sprint:${sprintId}`,
  });
  const filters = useTicketFilters(data?.tickets ?? []);

  if (!data) {
    if (loading) return <DrilldownSkeleton />;
    return (
      <PageError
        error={error}
        onRetry={reload}
        notFound={{
          icon: CalendarX,
          title: 'Sprint not found',
          message: 'It may have been removed by a re-import or a switch to kanban periods.',
          ctaLabel: 'Back to the team',
          ctaTo: teamId ? teamPath(teamId) : ORG_PATH,
        }}
      />
    );
  }

  const { team, sprint, stats, tickets, aiSummary } = data;
  const unit = sprintUnit(team.sprintType);
  const dates = sprint.startDate && sprint.endDate ? formatDateRange(sprint.startDate, sprint.endDate) : null;
  const saveSprint = async (patch) => {
    const updated = await updateSprint(sprint.id, patch);
    setData((prev) => ({ ...prev, sprint: { ...prev.sprint, ...updated } }));
  };

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumb={[
          { label: 'Overview', to: ORG_PATH },
          { label: team.name, to: teamPath(team.id) },
          { label: sprintLabel(sprint.name) },
        ]}
        title={sprintTitle(sprint.name, team.sprintType)}
        badges={
          <>
            <PhaseBadge sprint={stats} />
            <SprintTypeBadge sprintType={team.sprintType} cadenceDays={team.sprintCadenceDays} />
            <SyncBadge provider={team.syncProvider} />
          </>
        }
        description={
          [
            team.name,
            team.sprintType === 'kanban' && dates ? `tickets finished ${dates}` : dates,
            stats.inProgress && sprint.endDate ? endsInLabel(sprint.endDate) : null,
          ]
            .filter(Boolean)
            .join(' · ')
        }
        actions={<SprintPager teamId={team.id} sprintId={sprint.id} />}
      />

      <SprintSummary stats={stats} unit={unit} />

      <div className="grid gap-4 lg:grid-cols-2">
        <SprintGoalCard goal={sprint.sprintGoal} goalMet={sprint.goalMet} onSave={saveSprint} unit={unit} className="animate-rise" />
        <AiSummaryCard
          key={sprint.id}
          sprintId={sprint.id}
          summary={aiSummary}
          ticketCount={stats.ticketCount}
          unitOne={unit.one}
          onGenerated={(result) => setData((prev) => ({ ...prev, aiSummary: result }))}
          className="animate-rise"
        />
      </div>

      <section className="space-y-3 animate-rise" aria-labelledby="tickets-heading">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="tickets-heading" className="text-[13px] font-semibold text-white">
            Tickets <span className="font-normal text-zinc-600">{filters.filtered.length !== tickets.length && `${filters.filtered.length} of `}{tickets.length}</span>
          </h2>
          {tickets.length > 0 && <TicketFilters filters={filters} />}
        </div>
        <TicketTable
          tickets={filters.filtered}
          teamId={team.id}
          empty={
            tickets.length === 0 ? (
              <EmptyState compact icon={Inbox} title={`No tickets in this ${unit.one}`} message="A re-import or sync will fill it in." />
            ) : (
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
            )
          }
        />
      </section>
    </div>
  );
}
