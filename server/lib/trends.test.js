import { test } from 'node:test';
import assert from 'node:assert/strict';
import { detectTrends, parseTrendWindow, DEFAULT_TREND_WINDOW } from './trends.js';
import { validateSprintPatch } from './sprintGoals.js';

// Builds a stats row shaped like computeSprintStats output.
function row(name, { completed = 10, committed = 10, carryoverPct = 0, bug = 0, goalMet = null, ticketCount = 5 } = {}) {
  return {
    sprintId: name,
    sprint: name,
    committed,
    completed,
    carryoverPct,
    ticketCount,
    goalMet,
    byType: { feature: committed - bug, bug, tech_debt: 0, other: 0 },
  };
}

const flag = (result, kind) => result.flags.find((f) => f.kind === kind);

test('flags carryover rising 3 sprints in a row, not 2', () => {
  const rising3 = [5, 10, 15, 20].map((c, i) => row(`S${i}`, { carryoverPct: c }));
  const f = flag(detectTrends(rising3), 'carryover');
  assert.equal(f.streak, 3);
  assert.deepEqual(f.sprints, ['S0', 'S1', 'S2', 'S3']);
  assert.match(f.detail, /5% → 10% → 15% → 20%/);

  const rising2 = [20, 5, 10, 15].map((c, i) => row(`S${i}`, { carryoverPct: c }));
  assert.equal(flag(detectTrends(rising2), 'carryover'), undefined);
});

test('a trend that already reversed is not flagged', () => {
  const reversed = [5, 10, 15, 20, 10].map((c, i) => row(`S${i}`, { carryoverPct: c }));
  assert.equal(flag(detectTrends(reversed), 'carryover'), undefined);
});

test('flags bug ratio rising, using bug points / total points', () => {
  const sprints = [0, 1, 2, 3].map((bug, i) => row(`S${i}`, { committed: 10, bug }));
  const f = flag(detectTrends(sprints), 'bug_ratio');
  assert.equal(f.streak, 3);
  assert.match(f.detail, /0% → 10% → 20% → 30%/);
  // Same bug points on a growing total is a falling ratio.
  const diluted = [10, 20, 30, 40].map((committed, i) => row(`S${i}`, { committed, bug: 5 }));
  assert.equal(flag(detectTrends(diluted), 'bug_ratio'), undefined);
});

test('flags velocity dropping 20%+ two sprints in a row', () => {
  const dropping = [row('A', { completed: 30 }), row('B', { completed: 20 }), row('C', { completed: 16 })];
  const f = flag(detectTrends(dropping), 'velocity');
  assert.equal(f.severity, 'warning');
  assert.equal(f.streak, 2);
  // 20 -> 17 is only a 15% drop, so the streak is broken.
  const shallow = [row('A', { completed: 30 }), row('B', { completed: 20 }), row('C', { completed: 17 })];
  assert.equal(flag(detectTrends(shallow), 'velocity'), undefined);
});

test('flags velocity positively when stable/improving for 4 sprints', () => {
  const steady = [20, 19, 22, 21, 25].map((c, i) => row(`S${i}`, { completed: c }));
  const f = flag(detectTrends(steady), 'velocity');
  assert.equal(f.severity, 'positive');
  assert.equal(f.streak, 4);
  // Only 3 stable transitions.
  assert.equal(flag(detectTrends(steady.slice(1)), 'velocity'), undefined);
  // All zeros is not "stable".
  const zeros = [0, 0, 0, 0, 0].map((c, i) => row(`S${i}`, { completed: c }));
  assert.equal(flag(detectTrends(zeros), 'velocity'), undefined);
});

test('goal trend: 2+ assessed misses in a row, unassessed sprints skipped', () => {
  const sprints = [
    row('S1', { goalMet: 'met' }),
    row('S2', { goalMet: 'not_met' }),
    row('S3', { goalMet: null }),
    row('S4', { goalMet: 'partially_met' }),
  ];
  const f = flag(detectTrends(sprints), 'goal');
  assert.equal(f.streak, 2);
  assert.deepEqual(f.sprints, ['S2', 'S4']);
  assert.match(f.detail, /1 not met and 1 partially met/);

  sprints.push(row('S5', { goalMet: 'met' }));
  assert.equal(flag(detectTrends(sprints), 'goal'), undefined);
});

test('only the last `window` sprints are analyzed', () => {
  // Carryover rises across S0..S3, but a 3-sprint window only sees S1..S3.
  const sprints = [5, 10, 15, 20].map((c, i) => row(`S${i}`, { carryoverPct: c }));
  const result = detectTrends(sprints, { window: 3 });
  assert.equal(result.sprintsAnalyzed, 3);
  assert.equal(flag(result, 'carryover'), undefined);
  assert.equal(detectTrends(sprints).window, DEFAULT_TREND_WINDOW);
});

test('empty sprints are ignored and kanban teams say "periods"', () => {
  const sprints = [
    row('P1', { carryoverPct: 5 }),
    row('P2', { carryoverPct: 10 }),
    row('empty', { carryoverPct: 0, completed: 0, committed: 0, ticketCount: 0 }),
    row('P3', { carryoverPct: 15 }),
    row('P4', { carryoverPct: 20 }),
  ];
  const f = flag(detectTrends(sprints, { sprintType: 'kanban' }), 'carryover');
  assert.equal(f.streak, 3);
  assert.match(f.title, /periods/);
});

test('no history, no flags', () => {
  assert.deepEqual(detectTrends([]).flags, []);
  assert.deepEqual(detectTrends([row('only')]).flags, []);
});

test('parseTrendWindow accepts 2..24 and defaults to 6', () => {
  assert.equal(parseTrendWindow(undefined), 6);
  assert.equal(parseTrendWindow('8'), 8);
  assert.equal(parseTrendWindow('1'), null);
  assert.equal(parseTrendWindow('25'), null);
  assert.equal(parseTrendWindow('6.5'), null);
  assert.equal(parseTrendWindow('abc'), null);
});

test('validateSprintPatch accepts partial updates and rejects bad input', () => {
  assert.deepEqual(validateSprintPatch({ sprintGoal: '  Ship SSO  ' }), { sprintGoal: 'Ship SSO' });
  assert.deepEqual(validateSprintPatch({ sprintGoal: '   ' }), { sprintGoal: null });
  assert.deepEqual(validateSprintPatch({ goalMet: 'partially_met' }), { goalMet: 'partially_met' });
  assert.deepEqual(validateSprintPatch({ goalMet: null, sprintGoal: null }), { goalMet: null, sprintGoal: null });
  assert.throws(() => validateSprintPatch({}), /Nothing to update/);
  assert.throws(() => validateSprintPatch({ goalMet: 'done' }), /goalMet must be one of/);
  assert.throws(() => validateSprintPatch({ sprintGoal: 5 }), /string or null/);
  assert.throws(() => validateSprintPatch({ name: 'x' }), /Unknown field/);
  assert.throws(() => validateSprintPatch({ sprintGoal: 'x'.repeat(1001) }), /too long/);
  assert.throws(() => validateSprintPatch(null), /JSON object/);
});

// Regression: a kanban team's current period (or a scrum team's running
// sprint) has partial numbers, which used to read as a velocity collapse.
test('the in-progress sprint never triggers a velocity drop', () => {
  const history = [row('S1', { completed: 20 }), row('S2', { completed: 15 })];
  const running = { ...row('S3', { completed: 2 }), inProgress: true };
  assert.equal(flag(detectTrends([...history, running]), 'velocity'), undefined);
  // Once it closes at that level, it's a real drop and does flag.
  assert.equal(flag(detectTrends([...history, { ...running, inProgress: false }]), 'velocity').streak, 2);
});
