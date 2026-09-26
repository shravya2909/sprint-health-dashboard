// Sprint-health calculations. Pure functions over plain data, so they can be
// unit-tested without a database (see stats.test.js). Moved here from the
// old src/utils/calculations.js — the frontend now only renders these numbers.

export const TICKET_TYPES = ['feature', 'bug', 'tech_debt', 'other'];

// 'YYYY-MM-DD' for today (UTC). Sprint dates are date-only UTC values, so plain
// string comparison against this is a date comparison.
export const todayYmd = (now = new Date()) => now.toISOString().slice(0, 10);

// A sprint's numbers are final once it has ended. Synced sprints carry dates,
// so the current sprint (and a Linear team's pre-created upcoming cycles) can
// be told apart; CSV sprints have no dates and always count as closed.
//
// Headline numbers, trends, alerts and benchmarks only use "reportable"
// sprints: closed, with at least one ticket. Otherwise a half-finished sprint
// reads as a collapse in velocity, and an empty upcoming one as 0% completion.
export const isReportable = (s) => s.ticketCount > 0 && !s.inProgress && !s.upcoming;
export const reportableSprints = (sprintStats) => sprintStats.filter(isReportable);

// Natural numeric sort so "Sprint 2" sorts before "Sprint 10".
const sprintCollator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

// Oldest first. Uses start dates when every sprint has one; otherwise falls
// back to natural name order (CSV imports don't carry sprint dates).
export function sortSprintsChronologically(sprints) {
  const allDated = sprints.length > 0 && sprints.every((s) => s.startDate);
  return [...sprints].sort((a, b) => {
    if (allDated) {
      const diff = new Date(a.startDate) - new Date(b.startDate);
      if (diff !== 0) return diff;
    }
    return sprintCollator.compare(a.name, b.name);
  });
}

function emptyAggregate() {
  return {
    committed: 0,
    completed: 0,
    ticketCount: 0,
    doneCount: 0,
    carriedOverCount: 0,
    droppedCount: 0,
    carriedOverPoints: 0,
    droppedPoints: 0,
    byType: Object.fromEntries(TICKET_TYPES.map((t) => [t, 0])),
  };
}

// Adds one bucket of tickets (all sharing a status and type) to an aggregate.
function addBucket(agg, { status, type, points, count }) {
  agg.committed += points;
  agg.ticketCount += count;
  if (status === 'done') {
    agg.completed += points;
    agg.doneCount += count;
  } else if (status === 'carried_over') {
    agg.carriedOverCount += count;
    agg.carriedOverPoints += points;
  } else if (status === 'dropped') {
    agg.droppedCount += count;
    agg.droppedPoints += points;
  }
  const typeKey = agg.byType[type] !== undefined ? type : 'other';
  agg.byType[typeKey] += points;
}

function finalize(sprint, agg, today) {
  const startDate = sprint.startDate ?? null;
  const endDate = sprint.endDate ?? null;
  return {
    sprintId: sprint.id,
    sprint: sprint.name,
    startDate,
    endDate,
    upcoming: Boolean(startDate && startDate > today),
    inProgress: Boolean(endDate && endDate >= today && !(startDate && startDate > today)),
    sprintGoal: sprint.sprintGoal ?? null,
    goalMet: sprint.goalMet ?? null,
    ...agg,
    completionPct: agg.committed > 0 ? (agg.completed / agg.committed) * 100 : 0,
    carryoverPct: agg.ticketCount > 0 ? (agg.carriedOverCount / agg.ticketCount) * 100 : 0,
  };
}

// sprints: [{ id, name, startDate?, endDate? }]
// buckets: [{ sprintId, status, type, points, count }] — pre-aggregated rows
//          (from a GROUP BY) or one row per ticket with count = 1.
// Returns one stats row per sprint, oldest first. options.today ('YYYY-MM-DD')
// decides which sprints are still in progress; tests pin it.
export function computeSprintStats(sprints, buckets, { today = todayYmd() } = {}) {
  const aggBySprint = new Map(sprints.map((s) => [s.id, emptyAggregate()]));
  for (const bucket of buckets) {
    const agg = aggBySprint.get(bucket.sprintId);
    if (agg) addBucket(agg, bucket);
  }
  return sortSprintsChronologically(sprints).map((s) => finalize(s, aggBySprint.get(s.id), today));
}

// Stats for a single sprint from its full ticket list.
export function computeSingleSprintStats(sprint, tickets, options) {
  const buckets = tickets.map((t) => ({
    sprintId: sprint.id,
    status: t.status,
    type: t.type,
    points: t.story_points,
    count: 1,
  }));
  return computeSprintStats([sprint], buckets, options)[0];
}

// Average completed points over the most recent N rows (chronological input).
// Callers pass reportable sprints; averaging in an unfinished one drags it down.
export function computeAverageVelocity(sprintStats, n = 3) {
  if (sprintStats.length === 0) return 0;
  const recent = sprintStats.slice(-n);
  return recent.reduce((sum, s) => sum + s.completed, 0) / recent.length;
}

// Latest / previous reportable sprint (see isReportable).
export function getLatest(sprintStats) {
  const done = reportableSprints(sprintStats);
  return done.length > 0 ? done[done.length - 1] : null;
}

export function getPrevious(sprintStats) {
  const done = reportableSprints(sprintStats);
  return done.length > 1 ? done[done.length - 2] : null;
}

// The sprint currently running, if the team's sprints have dates.
export function getCurrent(sprintStats) {
  return sprintStats.find((s) => s.inProgress) ?? null;
}

const sprintRef = (s) => (s ? { sprintId: s.sprintId, sprint: s.sprint } : null);

export function computeKeyStats(sprintStats) {
  const done = reportableSprints(sprintStats);
  const latest = getLatest(sprintStats);
  const previous = getPrevious(sprintStats);
  return {
    avgVelocity: computeAverageVelocity(done, 3),
    completionRatePct: latest ? latest.completionPct : null,
    carryoverRatePct: latest ? latest.carryoverPct : null,
    // Previous closed sprint's rates, so the UI can show direction of change.
    previousCompletionRatePct: previous ? previous.completionPct : null,
    previousCarryoverRatePct: previous ? previous.carryoverPct : null,
    // Which sprints the numbers come from, so labels can name them.
    latestSprint: sprintRef(latest),
    currentSprint: sprintRef(getCurrent(sprintStats)),
    reportableCount: done.length,
  };
}

// 'up' / 'down' / 'flat' on completed points vs. the previous sprint.
export function computeTrend(latest, previous) {
  if (!latest || !previous) return 'flat';
  const diff = latest.completed - previous.completed;
  if (Math.abs(diff) < 0.01) return 'flat';
  return diff > 0 ? 'up' : 'down';
}

export function computeTeamSummary(team, sprintStats) {
  const latest = getLatest(sprintStats);
  const previous = getPrevious(sprintStats);
  return {
    teamId: team.id,
    team: team.name,
    sprintType: team.sprintType,
    sprintCadenceDays: team.sprintCadenceDays,
    sprintStats,
    latest,
    previous,
    current: getCurrent(sprintStats),
    trend: computeTrend(latest, previous),
  };
}

// teamSummaries: output of computeTeamSummary, one per team.
export function computeOrgRollup(teamSummaries) {
  const completionRates = teamSummaries
    .map((t) => t.latest?.completionPct)
    .filter((v) => v !== undefined && v !== null);
  const avgCompletionRate =
    completionRates.length > 0
      ? completionRates.reduce((sum, v) => sum + v, 0) / completionRates.length
      : 0;

  return {
    totalTeams: teamSummaries.length,
    // Distinct team+sprint instances with data — the same sprint name can
    // exist independently in several teams.
    totalActiveSprints: teamSummaries.reduce(
      (sum, t) => sum + t.sprintStats.filter((s) => s.ticketCount > 0).length,
      0
    ),
    // Teams with no closed sprint yet don't count toward the average.
    teamsReporting: completionRates.length,
    avgCompletionRate: completionRates.length > 0 ? avgCompletionRate : null,
    teamSummaries: [...teamSummaries].sort((a, b) => a.team.localeCompare(b.team)),
  };
}
