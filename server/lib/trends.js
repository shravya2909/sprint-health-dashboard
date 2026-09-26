// Trend detection over a team's recent sprint history. Pure functions over the
// per-sprint rows produced by computeSprintStats (see stats.js), so they can be
// unit-tested without a database (see trends.test.js).
//
// "For N consecutive sprints" means N sprint-over-sprint changes in a row that
// end at the most recent sprint, e.g. carryover rising in each of the last 3
// sprints needs 4 sprints of history. Only the trailing run counts: a trend
// that has already reversed isn't flagged.
//
// Kanban teams are treated the same way: each imported period is one row.

export const DEFAULT_TREND_WINDOW = 6;
export const MIN_TREND_WINDOW = 2;
export const MAX_TREND_WINDOW = 24;

export const TREND_CONFIG = {
  carryoverRiseStreak: 3, // carryover rate up in 3+ consecutive sprints
  bugRatioRiseStreak: 3, // bug points / total points up in 3+ consecutive sprints
  velocityDropPct: 20, // a "drop" is completed points falling by 20%+ ...
  velocityDropStreak: 2, // ... in 2+ consecutive sprints
  velocityStableTolerancePct: 10, // "stable" allows a dip of less than 10%
  velocityStableStreak: 4, // stable or improving for 4+ consecutive sprints
  goalMissStreak: 2, // 2+ assessed sprints in a row not fully met
};

// Floating-point noise shouldn't count as a rise.
const EPSILON = 1e-9;

export const TREND_SEVERITY = {
  WARNING: 'warning',
  POSITIVE: 'positive',
};

// Length of the run of consecutive pairs (ending at the last element) for
// which pairPasses(prev, curr) holds.
function trailingStreak(values, pairPasses) {
  let streak = 0;
  for (let i = values.length - 1; i > 0; i--) {
    if (!pairPasses(values[i - 1], values[i])) break;
    streak++;
  }
  return streak;
}

const round1 = (n) => Math.round(n * 10) / 10;
const pct = (n) => `${Math.round(n)}%`;

// Sprints with no tickets carry no signal (e.g. an empty placeholder sprint)
// and would read as a 0% rate or a 100% velocity drop.
const withTickets = (sprints) => sprints.filter((s) => s.ticketCount > 0);

function lastN(items, n) {
  return items.slice(-n);
}

function detectCarryover(sprints, config, unit) {
  const rows = withTickets(sprints);
  const streak = trailingStreak(rows, (a, b) => b.carryoverPct > a.carryoverPct + EPSILON);
  if (streak < config.carryoverRiseStreak) return null;
  const run = lastN(rows, streak + 1);
  return {
    kind: 'carryover',
    severity: TREND_SEVERITY.WARNING,
    title: `Carryover rising for ${streak} ${unit.plural} in a row`,
    detail: `Carryover rate went ${run.map((s) => pct(s.carryoverPct)).join(' → ')}.`,
    streak,
    sprints: run.map((s) => s.sprint),
  };
}

const bugRatio = (s) => (s.committed > 0 ? s.byType.bug / s.committed : null);

function detectBugRatio(sprints, config, unit) {
  const rows = withTickets(sprints).filter((s) => bugRatio(s) !== null);
  const streak = trailingStreak(rows, (a, b) => bugRatio(b) > bugRatio(a) + EPSILON);
  if (streak < config.bugRatioRiseStreak) return null;
  const run = lastN(rows, streak + 1);
  return {
    kind: 'bug_ratio',
    severity: TREND_SEVERITY.WARNING,
    title: `Bug share of points rising for ${streak} ${unit.plural} in a row`,
    detail: `Bug points as a share of total went ${run.map((s) => pct(bugRatio(s) * 100)).join(' → ')}.`,
    streak,
    sprints: run.map((s) => s.sprint),
  };
}

function detectVelocity(sprints, config, unit) {
  const rows = withTickets(sprints);
  const dropFactor = 1 - config.velocityDropPct / 100;
  const stableFactor = 1 - config.velocityStableTolerancePct / 100;

  const dropStreak = trailingStreak(
    rows,
    (a, b) => a.completed > 0 && b.completed <= a.completed * dropFactor + EPSILON
  );
  if (dropStreak >= config.velocityDropStreak) {
    const run = lastN(rows, dropStreak + 1);
    return {
      kind: 'velocity',
      severity: TREND_SEVERITY.WARNING,
      title: `Velocity down ${config.velocityDropPct}%+ for ${dropStreak} ${unit.plural} in a row`,
      detail: `Completed points went ${run.map((s) => round1(s.completed)).join(' → ')}.`,
      streak: dropStreak,
      sprints: run.map((s) => s.sprint),
    };
  }

  // A team completing nothing every sprint is "stable" only in a useless sense.
  const stableStreak = trailingStreak(
    rows,
    (a, b) => a.completed > 0 && b.completed > 0 && b.completed >= a.completed * stableFactor - EPSILON
  );
  if (stableStreak >= config.velocityStableStreak) {
    const run = lastN(rows, stableStreak + 1);
    return {
      kind: 'velocity',
      severity: TREND_SEVERITY.POSITIVE,
      title: `Velocity stable or improving for ${stableStreak} ${unit.plural}`,
      detail: `Completed points went ${run.map((s) => round1(s.completed)).join(' → ')}.`,
      streak: stableStreak,
      sprints: run.map((s) => s.sprint),
    };
  }
  return null;
}

const GOAL_MISSES = ['not_met', 'partially_met'];

function detectGoals(sprints, config, unit) {
  // Sprints nobody has assessed yet are skipped rather than breaking the run.
  const assessed = sprints.filter((s) => s.goalMet);
  let streak = 0;
  for (let i = assessed.length - 1; i >= 0 && GOAL_MISSES.includes(assessed[i].goalMet); i--) streak++;
  if (streak < config.goalMissStreak) return null;
  const run = lastN(assessed, streak);
  const notMet = run.filter((s) => s.goalMet === 'not_met').length;
  return {
    kind: 'goal',
    severity: TREND_SEVERITY.WARNING,
    title: `${unit.goal} missed ${streak} ${unit.plural} in a row`,
    detail:
      notMet === streak
        ? `Goal not met in each of the last ${streak} assessed ${unit.plural}.`
        : `${notMet} not met and ${streak - notMet} partially met across the last ${streak} assessed ${unit.plural}.`,
    streak,
    sprints: run.map((s) => s.sprint),
  };
}

const DETECTORS = [detectVelocity, detectCarryover, detectBugRatio, detectGoals];

// sprintStats: chronological rows from computeSprintStats (oldest first).
// Returns { window, sprintsAnalyzed, flags } where each flag is
// { kind, severity, title, detail, streak, sprints }.
export function detectTrends(sprintStats, { window = DEFAULT_TREND_WINDOW, sprintType = 'scrum', config = TREND_CONFIG } = {}) {
  // A sprint still running (or not started) has partial numbers: its
  // "completed" would read as a velocity collapse and fire a false alert.
  const closed = sprintStats.filter((s) => !s.inProgress && !s.upcoming);
  const recent = lastN(closed, window);
  const unit = sprintType === 'kanban' ? { plural: 'periods', goal: 'Period goal' } : { plural: 'sprints', goal: 'Sprint goal' };
  const flags = DETECTORS.map((detect) => detect(recent, config, unit)).filter(Boolean);
  return { window, sprintsAnalyzed: recent.length, flags };
}

// Parses the ?window= query param. Returns the default when absent, or null
// when it's present but invalid.
export function parseTrendWindow(raw) {
  if (raw === undefined || raw === '') return DEFAULT_TREND_WINDOW;
  if (!/^\d+$/.test(String(raw))) return null;
  const n = Number(raw);
  return n >= MIN_TREND_WINDOW && n <= MAX_TREND_WINDOW ? n : null;
}
