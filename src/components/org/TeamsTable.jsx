import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import TrendArrow from '../team/TrendArrow';
import DistributionStrip from '../charts/DistributionStrip';
import Sparkline from '../charts/Sparkline';
import { SprintTypeBadge, SyncBadge } from '../ui/Badge';
import { TABLE_WRAP, TH, TD, TD_BASE, TR, LINK } from '../../lib/uiClasses';
import { completionRateTone, carryoverRateTone } from '../../lib/thresholds';
import { toneClasses } from '../../lib/tone';
import { SEVERITY_COLORS } from '../../lib/chartColors';
import { formatNumber, formatPct, ordinal, EMPTY } from '../../lib/format';
import { sprintLabel, sprintUnit } from '../../lib/units';
import { sprintPath, teamPath } from '../../lib/paths';

const SEVERITY_RANK = { critical: 0, warning: 1 };
const isReportable = (s) => s.ticketCount > 0 && !s.inProgress && !s.upcoming;

// Where the team sits among all teams, as a strip + percentile. Understated:
// it's context for the number, not a scoreboard.
function Benchmark({ label, metric, values, median, domain, format }) {
  if (!metric || metric.value === null) return null;
  const parts = [`${label} ${format(metric.value)}`];
  if (metric.percentile !== null) parts.push(`${ordinal(metric.percentile)} percentile among teams`);
  if (metric.vsMedian) parts.push(`${metric.vsMedian === 'at' ? 'at' : metric.vsMedian} the org median (${format(median)})`);
  const title = parts.join(' · ');
  return (
    <span className="hidden items-center gap-1.5 lg:inline-flex" title={title}>
      <DistributionStrip value={metric.value} values={values} median={median} domain={domain} title={title} width={56} />
      {metric.percentile !== null && <span className="w-10 text-[11px] font-normal tabular text-zinc-600">{ordinal(metric.percentile)}</span>}
    </span>
  );
}

function Health({ severity, count }) {
  if (!severity) return <span className="text-xs text-zinc-600">Stable</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium" style={{ color: SEVERITY_COLORS[severity] }}>
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: SEVERITY_COLORS[severity] }} aria-hidden="true" />
      {count} {severity === 'critical' ? 'critical' : count === 1 ? 'warning' : 'warnings'}
    </span>
  );
}

// Every team with its latest finished sprint. Teams with active alerts come
// first (triage), the rest alphabetically — never ranked by performance.
//
// teamSummaries: rollup.teamSummaries. benchmarks: GET /api/org/benchmarks
// (optional). alerts: active org alerts. teams: team list (for sync badges).
export default function TeamsTable({ teamSummaries, benchmarks, alerts = [], teams = [], unit }) {
  const navigate = useNavigate();
  const bench = new Map((benchmarks?.teams || []).map((t) => [t.teamId, t]));
  const values = (key) => (benchmarks?.teams || []).map((t) => t[key].value);
  const variationMax = Math.max(50, ...values('velocityVariationPct').filter((v) => v !== null));
  const showBench = benchmarks && benchmarks.teamCount > 1;
  const syncByTeam = new Map(teams.map((t) => [t.id, t.syncProvider]));

  const alertsByTeam = new Map();
  for (const a of alerts) alertsByTeam.set(a.teamId, [...(alertsByTeam.get(a.teamId) || []), a]);
  const worst = (teamId) =>
    (alertsByTeam.get(teamId) || []).reduce((w, a) => (w === null || SEVERITY_RANK[a.severity] < SEVERITY_RANK[w] ? a.severity : w), null);

  const rows = [...teamSummaries].sort((a, b) => {
    const wa = worst(a.teamId);
    const wb = worst(b.teamId);
    const ra = wa === null ? 9 : SEVERITY_RANK[wa];
    const rb = wb === null ? 9 : SEVERITY_RANK[wb];
    return ra - rb || a.team.localeCompare(b.team);
  });

  return (
    <div className={TABLE_WRAP}>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={TH}>Team</th>
            <th className={TH}>Health</th>
            <th className={TH}>Latest {unit.one}</th>
            <th className={TH}>Completion</th>
            <th className={TH}>Carryover</th>
            <th className={TH}>Velocity</th>
            <th className={TH}>
              <span className="sr-only">Open</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((t) => {
            const severity = worst(t.teamId);
            const teamAlerts = alertsByTeam.get(t.teamId) || [];
            const latest = t.latest;
            const b = bench.get(t.teamId);
            const recent = t.sprintStats.filter(isReportable).slice(-6);
            const teamUnit = sprintUnit(t.sprintType);
            return (
              <tr key={t.teamId} className={`${TR} group cursor-pointer`} onClick={() => navigate(teamPath(t.teamId))}>
                <td
                  className={`${TD_BASE} relative`}
                  style={severity ? { boxShadow: `inset 2px 0 0 ${SEVERITY_COLORS[severity]}` } : undefined}
                >
                  <span className="flex items-center gap-2">
                    <Link to={teamPath(t.teamId)} onClick={(e) => e.stopPropagation()} className="font-medium text-white">
                      {t.team}
                    </Link>
                    <SprintTypeBadge sprintType={t.sprintType} cadenceDays={t.sprintCadenceDays} />
                    <SyncBadge provider={syncByTeam.get(t.teamId)} />
                  </span>
                </td>
                <td className={TD_BASE}>
                  <Health severity={severity} count={teamAlerts.length} />
                </td>
                <td className={TD}>
                  {latest ? (
                    <Link
                      to={sprintPath(t.teamId, latest.sprintId)}
                      onClick={(e) => e.stopPropagation()}
                      className={`${LINK} text-zinc-400 hover:text-white`}
                    >
                      {sprintLabel(latest.sprint)}
                    </Link>
                  ) : (
                    <span className="text-zinc-600" title={`No finished ${teamUnit.one} with tickets yet`}>
                      None yet
                    </span>
                  )}
                </td>
                <td className={`${TD_BASE} font-medium ${latest ? toneClasses(completionRateTone(latest.completionPct)).text : 'text-zinc-600'}`}>
                  <span className="flex items-center gap-2.5">
                    <span className="w-9 tabular">{latest ? formatPct(latest.completionPct) : EMPTY}</span>
                    {showBench && (
                      <Benchmark
                        label="Completion"
                        metric={b?.completionPct}
                        values={values('completionPct')}
                        median={benchmarks.medians.completionPct}
                        domain={[0, 100]}
                        format={formatPct}
                      />
                    )}
                  </span>
                </td>
                <td className={`${TD_BASE} font-medium ${latest ? toneClasses(carryoverRateTone(latest.carryoverPct)).text : 'text-zinc-600'}`}>
                  <span className="flex items-center gap-2.5">
                    <span className="w-9 tabular">{latest ? formatPct(latest.carryoverPct) : EMPTY}</span>
                    {showBench && (
                      <Benchmark
                        label="Carryover"
                        metric={b?.carryoverPct}
                        values={values('carryoverPct')}
                        median={benchmarks.medians.carryoverPct}
                        domain={[0, 100]}
                        format={formatPct}
                      />
                    )}
                  </span>
                </td>
                <td className={TD}>
                  {recent.length > 0 ? (
                    <span className="flex items-center gap-2.5">
                      <Sparkline
                        points={recent.map((s) => ({ label: sprintLabel(s.sprint), value: s.completed }))}
                        formatValue={(v) => `${formatNumber(v)} pts completed`}
                        ariaLabel={`Completed points over the last ${recent.length} ${teamUnit.many}`}
                        width={64}
                        height={22}
                      />
                      <span className="w-9 text-right tabular text-zinc-300">{formatNumber(latest?.completed)}</span>
                      <TrendArrow trend={t.trend} />
                      {showBench && b?.velocityVariationPct.value != null && (
                        <span
                          className="hidden text-[11px] tabular text-zinc-600 xl:inline"
                          title={`Velocity varies ±${Math.round(b.velocityVariationPct.value)}% ${sprintUnit(t.sprintType).one} to ${sprintUnit(t.sprintType).one} (${ordinal(b.velocityVariationPct.percentile ?? 50)} percentile for steadiness). Scale: 0–${Math.round(variationMax)}%.`}
                        >
                          ±{Math.round(b.velocityVariationPct.value)}%
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="text-zinc-600">{EMPTY}</span>
                  )}
                </td>
                <td className={`${TD} w-8 text-right`}>
                  <ChevronRight
                    className="ml-auto h-4 w-4 text-zinc-700 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400"
                    aria-hidden="true"
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
