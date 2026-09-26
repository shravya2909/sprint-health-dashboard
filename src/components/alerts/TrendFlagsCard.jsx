import { Activity, CheckCircle2, EyeOff, Hourglass, TrendingUp } from 'lucide-react';
import { fetchAlerts, fetchTeamTrends } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import Panel from '../ui/Panel';
import { ErrorNotice } from '../ui/Notice';
import { TextLines } from '../ui/Skeleton';
import AlertRow from './AlertRow';
import { sprintLabel, sprintUnit, countOf } from '../../lib/units';

// Trends need a few finished sprints before a streak can mean anything.
const MIN_SPRINTS_FOR_TRENDS = 3;

// "Trends & signals" for one team, combining stored alerts with the live trend
// engine (server/lib/trends.js):
//   - active alerts: risk trends needing attention, with Acknowledge
//   - acknowledged: risk trends still present but already seen (muted)
//   - positive trends (e.g. steady velocity): informational, never alert
export default function TrendFlagsCard({ teamId, sprintType }) {
  const { data, error, loading, reload, setData } = useApi(
    (opts) =>
      Promise.all([fetchAlerts({ teamId, status: 'active' }, opts), fetchTeamTrends(teamId, opts)]).then(([alerts, trends]) => ({
        alerts,
        trends,
      })),
    [teamId],
    { cacheKey: `team-signals:${teamId}`, refreshOn: 'alerts' }
  );

  const unit = sprintUnit(sprintType);
  const flags = data?.trends.flags || [];
  const activeKinds = new Set((data?.alerts || []).map((a) => a.trendType));
  const acknowledged = flags.filter((f) => f.severity === 'warning' && !activeKinds.has(f.kind));
  const positive = flags.filter((f) => f.severity === 'positive');
  const analyzed = data?.trends.sprintsAnalyzed ?? 0;
  const tooFew = data && analyzed < MIN_SPRINTS_FOR_TRENDS;
  const quiet = data && data.alerts.length === 0 && acknowledged.length === 0 && positive.length === 0;

  const dropAlert = (alert) => setData((prev) => ({ ...prev, alerts: prev.alerts.filter((a) => a.id !== alert.id) }));

  return (
    <Panel
      icon={Activity}
      title="Trends & signals"
      meta={data ? `last ${countOf(analyzed, unit)} finished` : null}
      bodyClassName="px-4 py-1"
      className={data?.alerts.some((a) => a.severity === 'critical') ? 'border-rose-500/25' : ''}
    >
      {loading && <TextLines lines={2} className="py-3" />}
      {error && !data && <ErrorNotice error={error} prefix="Couldn't load trends." className="my-3" action={<RetryLink onClick={reload} />} />}

      {data && (
        <ul className="divide-y divide-white/5">
          {data.alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} showTeam={false} onAcknowledged={dropAlert} />
          ))}

          {acknowledged.map((flag) => (
            <li key={`ack-${flag.kind}`} className="flex items-start gap-3 py-3">
              <EyeOff className="mt-0.5 h-4 w-4 shrink-0 text-zinc-600" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm text-zinc-400">{flag.title}</p>
                <p className="mt-0.5 text-xs text-zinc-600">Acknowledged, still present. {flag.detail}</p>
              </div>
            </li>
          ))}

          {positive.map((flag) => (
            <li key={`pos-${flag.kind}`} className="flex items-start gap-3 py-3">
              <TrendingUp className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-sm text-zinc-200">{flag.title}</p>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {flag.detail} <span className="text-zinc-600">({flag.sprints.map(sprintLabel).join(', ')})</span>
                </p>
              </div>
            </li>
          ))}

          {quiet &&
            (tooFew ? (
              <li className="flex items-start gap-3 py-3 text-sm text-zinc-400">
                <Hourglass className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
                <span>
                  Not enough history yet. Trends need at least {countOf(MIN_SPRINTS_FOR_TRENDS, unit)} with tickets; this team has{' '}
                  {analyzed === 0 ? 'none finished' : countOf(analyzed, unit)} so far.
                </span>
              </li>
            ) : (
              <li className="flex items-center gap-3 py-3 text-sm text-zinc-400">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                No risk signals. Carryover, bug share, velocity and goals are all holding steady.
              </li>
            ))}
        </ul>
      )}
    </Panel>
  );
}

function RetryLink({ onClick }) {
  return (
    <button onClick={onClick} className="text-xs font-medium underline underline-offset-2 hover:text-white">
      Retry
    </button>
  );
}
