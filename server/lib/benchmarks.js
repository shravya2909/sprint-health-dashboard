// Cross-team benchmarking: where each team's latest numbers sit in the org's
// distribution. Pure functions over computeTeamSummary output (see
// benchmarks.test.js). Framed as context ("below the org median"), not a
// ranking: teams come back in name order.

import { detectTrends, DEFAULT_TREND_WINDOW, TREND_SEVERITY } from './trends.js';
import { reportableSprints } from './stats.js';

// Velocity variation needs a few data points to mean anything.
export const MIN_SPRINTS_FOR_STABILITY = 3;

export const METRICS = {
  completionPct: { higherIsBetter: true },
  carryoverPct: { higherIsBetter: false },
  // Coefficient of variation of completed points (std dev / mean, as %).
  velocityVariationPct: { higherIsBetter: false },
};

const EPSILON = 1e-9;

export function median(values) {
  const sorted = values.filter((v) => v !== null && v !== undefined).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

// Share of the OTHER teams (with a value) that this value does better than,
// counting ties as half: 100 = better than all, 50 = the middle, 0 = behind
// all. Null when the team has no value or there's nobody to compare against.
export function percentileRank(value, otherValues, higherIsBetter) {
  if (value === null || value === undefined) return null;
  const others = otherValues.filter((v) => v !== null && v !== undefined);
  if (others.length === 0) return null;
  let better = 0;
  let ties = 0;
  for (const o of others) {
    if (Math.abs(o - value) < EPSILON) ties++;
    else if (higherIsBetter ? value > o : value < o) better++;
  }
  return ((better + ties / 2) / others.length) * 100;
}

// Coefficient of variation of completed points over recent sprints with
// tickets. Null with fewer than MIN_SPRINTS_FOR_STABILITY sprints, or when the
// team completed nothing (variation is undefined).
export function velocityVariationPct(sprintStats, window = DEFAULT_TREND_WINDOW) {
  const recent = reportableSprints(sprintStats).slice(-window);
  if (recent.length < MIN_SPRINTS_FOR_STABILITY) return null;
  const values = recent.map((s) => s.completed);
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  if (mean <= 0) return null;
  const variance = values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length;
  return (Math.sqrt(variance) / mean) * 100;
}

// Reuses the trend engine's velocity flag: 'stable_or_improving' | 'dropping' | null.
function velocityTrend(summary, window) {
  const flag = detectTrends(summary.sprintStats, { window, sprintType: summary.sprintType }).flags.find(
    (f) => f.kind === 'velocity'
  );
  if (!flag) return null;
  return flag.severity === TREND_SEVERITY.POSITIVE ? 'stable_or_improving' : 'dropping';
}

function position(value, med) {
  if (value === null || med === null) return null;
  if (Math.abs(value - med) < EPSILON) return 'at';
  return value > med ? 'above' : 'below';
}

// teamSummaries: computeTeamSummary output, one per team.
// Returns { window, teamCount, medians, teams } where each team has, per
// metric, { value, percentile, vsMedian } plus the latest sprint it's from.
export function computeOrgBenchmarks(teamSummaries, { window = DEFAULT_TREND_WINDOW } = {}) {
  const rows = teamSummaries.map((summary) => {
    // summary.latest is already the latest closed sprint with tickets (stats.js).
    const latest = summary.latest;
    return {
      summary,
      latest,
      values: {
        completionPct: latest ? latest.completionPct : null,
        carryoverPct: latest ? latest.carryoverPct : null,
        velocityVariationPct: velocityVariationPct(summary.sprintStats, window),
      },
    };
  });

  const medians = Object.fromEntries(
    Object.keys(METRICS).map((key) => [key, median(rows.map((r) => r.values[key]))])
  );

  const teams = rows.map((row, i) => {
    const metrics = {};
    for (const [key, { higherIsBetter }] of Object.entries(METRICS)) {
      const others = rows.filter((_, j) => j !== i).map((r) => r.values[key]);
      const value = row.values[key];
      metrics[key] = {
        value,
        percentile: percentileRank(value, others, higherIsBetter),
        vsMedian: position(value, medians[key]),
      };
    }
    return {
      teamId: row.summary.teamId,
      team: row.summary.team,
      sprintType: row.summary.sprintType,
      latestSprint: row.latest ? { sprintId: row.latest.sprintId, sprint: row.latest.sprint } : null,
      ...metrics,
      velocityTrend: velocityTrend(row.summary, window),
    };
  });

  teams.sort((a, b) => a.team.localeCompare(b.team));
  return { window, teamCount: teams.length, medians, teams };
}
