import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowRight, CalendarClock, Gauge, Inbox, RotateCcw, TrendingUp, Users } from 'lucide-react';
import { fetchTeamSprints } from '../lib/api';
import { useApi } from '../lib/useApi';
import { completionRateTone, carryoverRateTone } from '../lib/thresholds';
import { sprintLabel, sprintUnit } from '../lib/units';
import { endsInLabel, formatPct, formatPoints } from '../lib/format';
import { ORG_PATH, UPLOAD_PATH, sprintPath, teamSettingsPath } from '../lib/paths';
import TeamHeader from '../components/team/TeamHeader';
import StatCard from '../components/ui/StatCard';
import EmptyState from '../components/ui/EmptyState';
import { PageError } from '../components/ui/PageStatus';
import { DashboardSkeleton } from '../components/ui/Skeleton';
import TrendFlagsCard from '../components/alerts/TrendFlagsCard';
import VelocityChart from '../components/charts/VelocityChart';
import SprintCompositionChart from '../components/charts/SprintCompositionChart';
import SprintTable from '../components/team/SprintTable';

// The sprint running now, if the team's sprints have dates (synced teams, kanban
// periods). Its numbers are partial, so they're shown here and not in the stats.
function CurrentSprintStrip({ sprint, teamId }) {
  return (
    <Link
      to={sprintPath(teamId, sprint.sprintId)}
      className="group flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-white/10 bg-hatch px-4 py-2.5 text-sm transition-colors hover:border-white/20 animate-rise"
    >
      <span className="flex items-center gap-2 font-medium text-white">
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </span>
        {sprintLabel(sprint.sprint)} is in progress
      </span>
      <span className="text-zinc-400">
        {formatPoints(sprint.completed)} done so far
        {sprint.endDate && <span className="text-zinc-600"> · {endsInLabel(sprint.endDate)}</span>}
      </span>
      <span className="ml-auto flex items-center gap-1 text-xs text-zinc-500 transition-colors group-hover:text-white">
        Not counted until it ends
        <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
      </span>
    </Link>
  );
}

export default function TeamDashboardPage() {
  const { teamId } = useParams();
  const navigate = useNavigate();
  const { data, error, loading, reload } = useApi((opts) => fetchTeamSprints(teamId, opts), [teamId], {
    cacheKey: `team-sprints:${teamId}`,
    refreshOn: 'data',
  });

  if (!data) {
    if (loading) return <DashboardSkeleton label="Loading team" />;
    return (
      <PageError
        error={error}
        onRetry={reload}
        notFound={{
          icon: Users,
          title: 'Team not found',
          message: "It may have been renamed or deleted. Pick a team with the switcher (⌘K), or head back to the overview.",
          ctaLabel: 'Back to overview',
          ctaTo: ORG_PATH,
        }}
      />
    );
  }

  const { team, sprints, keyStats } = data;
  const unit = sprintUnit(team.sprintType);
  const current = sprints.find((s) => s.inProgress);
  const openSprint = (s) => navigate(sprintPath(team.id, s.sprintId));
  const latestLabel = keyStats.latestSprint ? sprintLabel(keyStats.latestSprint.sprint) : null;
  const previousDelta = (now, before) => (now !== null && before !== null ? now - before : null);

  if (sprints.length === 0) {
    return (
      <div className="space-y-6">
        <TeamHeader team={team} />
        <EmptyState
          icon={Inbox}
          title={`No ${unit.many} yet`}
          message={
            team.syncProvider
              ? `Nothing has synced yet. Run a sync from Settings, or check the connection there.`
              : `Import a CSV with this team's tickets, or connect Linear or Azure DevOps in Settings to sync them.`
          }
          ctaLabel={team.syncProvider ? 'Open settings' : 'Import a CSV'}
          ctaTo={team.syncProvider ? teamSettingsPath(team.id) : UPLOAD_PATH}
          secondaryLabel={team.syncProvider ? undefined : 'Connect a tracker'}
          secondaryTo={team.syncProvider ? undefined : teamSettingsPath(team.id)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <TeamHeader team={team} />

      {current && <CurrentSprintStrip sprint={current} teamId={team.id} />}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard
          label="Velocity"
          value={keyStats.reportableCount > 0 ? formatPoints(keyStats.avgVelocity) : '—'}
          icon={Gauge}
          detail={
            keyStats.reportableCount > 0
              ? `Avg completed, last ${Math.min(3, keyStats.reportableCount)} finished ${keyStats.reportableCount === 1 ? unit.one : unit.many}`
              : `No finished ${unit.one} yet`
          }
          style={{ '--stagger': 0 }}
        />
        <StatCard
          label="Completion"
          value={formatPct(keyStats.completionRatePct)}
          tone={completionRateTone(keyStats.completionRatePct)}
          icon={TrendingUp}
          delta={{
            value: previousDelta(keyStats.completionRatePct, keyStats.previousCompletionRatePct),
            betterWhen: 'up',
            suffix: ' pts',
          }}
          detail={latestLabel}
          to={keyStats.latestSprint ? sprintPath(team.id, keyStats.latestSprint.sprintId) : undefined}
          style={{ '--stagger': 1 }}
        />
        <StatCard
          label="Carryover"
          value={formatPct(keyStats.carryoverRatePct)}
          tone={carryoverRateTone(keyStats.carryoverRatePct)}
          icon={RotateCcw}
          delta={{
            value: previousDelta(keyStats.carryoverRatePct, keyStats.previousCarryoverRatePct),
            betterWhen: 'down',
            suffix: ' pts',
          }}
          detail={latestLabel ? `of tickets, ${latestLabel}` : null}
          to={keyStats.latestSprint ? sprintPath(team.id, keyStats.latestSprint.sprintId) : undefined}
          style={{ '--stagger': 2 }}
        />
      </div>

      <TrendFlagsCard teamId={team.id} sprintType={team.sprintType} />

      <VelocityChart
        sprints={sprints}
        description={`Committed vs. completed points per ${unit.one}. Click a bar to open it.`}
        average={keyStats.reportableCount > 0 ? keyStats.avgVelocity : null}
        averageLabel="avg"
        onSelect={openSprint}
      />
      <SprintCompositionChart sprints={sprints} sprintType={team.sprintType} onSelect={openSprint} />
      <SprintTable sprints={sprints} teamId={team.id} sprintType={team.sprintType} />

      {team.sprintType === 'kanban' && (
        <p className="flex items-center gap-2 text-xs text-zinc-600">
          <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
          Kanban team: tickets are grouped into {team.sprintCadenceDays}-day reporting periods by the date they finished.
        </p>
      )}
    </div>
  );
}
