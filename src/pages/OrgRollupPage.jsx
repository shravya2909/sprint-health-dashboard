import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BarChart3, FileSpreadsheet, Layers, Plus, Siren, TrendingUp, Upload, Users } from 'lucide-react';
import { fetchOrgAlerts, fetchOrgBenchmarks, fetchOrgRollup, fetchTeams } from '../lib/api';
import { useApi } from '../lib/useApi';
import { completionRateTone } from '../lib/thresholds';
import { cycleUnit } from '../lib/units';
import { formatPct, plural } from '../lib/format';
import { UPLOAD_PATH } from '../lib/paths';
import PageHeader from '../components/ui/PageHeader';
import StatCard from '../components/ui/StatCard';
import EmptyState from '../components/ui/EmptyState';
import { PageError } from '../components/ui/PageStatus';
import { OrgSkeleton } from '../components/ui/Skeleton';
import SignalsPanel from '../components/alerts/SignalsPanel';
import TeamsTable from '../components/org/TeamsTable';
import TeamComparisonChart from '../components/charts/TeamComparisonChart';
import NewTeamDialog from '../components/org/NewTeamDialog';
import { BTN_PRIMARY, BTN_SECONDARY } from '../lib/uiClasses';

export default function OrgRollupPage() {
  const rollup = useApi(fetchOrgRollup, [], { cacheKey: 'org-rollup', refreshOn: 'data' });
  // Benchmarks, alerts and the team list add context; the page works without them.
  const benchmarks = useApi(fetchOrgBenchmarks, [], { cacheKey: 'org-benchmarks', refreshOn: 'data' });
  const alertFeed = useApi(fetchOrgAlerts, [], { cacheKey: 'org-alerts', refreshOn: 'alerts' });
  const teams = useApi(fetchTeams, [], { cacheKey: 'teams', refreshOn: 'data' });
  const [creating, setCreating] = useState(false);
  const newTeamDialog = <NewTeamDialog open={creating} onClose={() => setCreating(false)} />;

  const org = rollup.data;
  if (!org) return rollup.loading ? <OrgSkeleton /> : <PageError error={rollup.error} onRetry={rollup.reload} />;

  if (org.totalTeams === 0) {
    return (
      <>
        <EmptyState
          icon={BarChart3}
          title="No sprint data yet"
          message="Import a Jira or Linear CSV export to see velocity, completion and carryover for every team, or create a team and sync it straight from Linear or Azure DevOps. Want to look around first? Import sample-sprint-data.csv from the project root."
          ctaLabel="Import a CSV"
          ctaTo={UPLOAD_PATH}
          action={
            <button className={BTN_SECONDARY} onClick={() => setCreating(true)}>
              <Plus className="h-3.5 w-3.5" />
              New team
            </button>
          }
        />
        {newTeamDialog}
      </>
    );
  }

  const unit = cycleUnit(org.teamSummaries.map((t) => t.sprintType));
  const alerts = alertFeed.data?.alerts ?? [];
  const critical = alerts.filter((a) => a.severity === 'critical').length;
  const teamsNeedingAttention = new Set(alerts.map((a) => a.teamId)).size;
  const signalTone = !alertFeed.data ? 'neutral' : critical > 0 ? 'bad' : alerts.length > 0 ? 'warning' : 'good';

  return (
    <div className="space-y-8">
      <PageHeader
        title="Overview"
        description={`Sprint health across ${plural(org.totalTeams, 'team')}. Numbers come from each team's latest finished ${unit.one}; ${unit.many} still in progress aren't counted until they end.`}
        actions={
          <>
            <button className={BTN_SECONDARY} onClick={() => setCreating(true)}>
              <Plus className="h-3.5 w-3.5" />
              New team
            </button>
            <Link to={UPLOAD_PATH} className={BTN_PRIMARY}>
              <Upload className="h-3.5 w-3.5" />
              Import CSV
            </Link>
          </>
        }
      />
      {newTeamDialog}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          label="Teams"
          value={org.totalTeams}
          icon={Users}
          detail={teamsNeedingAttention > 0 ? `${teamsNeedingAttention} need attention` : 'All stable'}
          style={{ '--stagger': 0 }}
        />
        <StatCard
          label="Avg completion"
          value={formatPct(org.avgCompletionRate)}
          tone={completionRateTone(org.avgCompletionRate)}
          icon={TrendingUp}
          detail={
            org.teamsReporting < org.totalTeams
              ? `${org.teamsReporting} of ${org.totalTeams} teams reporting`
              : `Latest finished ${unit.one}, per team`
          }
          style={{ '--stagger': 1 }}
        />
        <StatCard
          label="Active signals"
          value={alertFeed.data ? alerts.length : '—'}
          tone={signalTone}
          icon={Siren}
          detail={critical > 0 ? `${critical} critical` : alerts.length > 0 ? 'Warnings only' : 'Nothing trending badly'}
          style={{ '--stagger': 2 }}
        />
        <StatCard
          label={`${unit.Many} tracked`}
          value={org.totalActiveSprints}
          icon={Layers}
          detail="With at least one ticket"
          style={{ '--stagger': 3 }}
        />
      </div>

      {alertFeed.data && <SignalsPanel feed={alertFeed} />}

      <section aria-labelledby="teams-heading" className="space-y-3 animate-rise">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="teams-heading" className="text-[13px] font-semibold text-white">
            Teams
          </h2>
          <p className="text-xs text-zinc-600">
            {benchmarks.data?.teamCount > 1
              ? 'Strips show each team among all teams (white dot) with the org median marked. Hover for detail.'
              : 'Teams with active signals are listed first.'}
          </p>
        </div>
        <TeamsTable
          teamSummaries={org.teamSummaries}
          benchmarks={benchmarks.data}
          alerts={alerts}
          teams={teams.data || []}
          unit={unit}
        />
      </section>

      {org.teamSummaries.length > 1 && (
        <TeamComparisonChart teamSummaries={org.teamSummaries} unit={unit} median={benchmarks.data?.medians.completionPct ?? null} />
      )}

      {org.teamsReporting === 0 && (
        <EmptyState
          compact
          icon={FileSpreadsheet}
          title={`No finished ${unit.many} yet`}
          message={`Headline numbers appear once a ${unit.one} with tickets has ended.`}
        />
      )}
    </div>
  );
}
