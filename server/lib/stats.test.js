import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeSprintStats,
  computeSingleSprintStats,
  computeAverageVelocity,
  computeKeyStats,
  computeTrend,
  computeTeamSummary,
  computeOrgRollup,
  sortSprintsChronologically,
} from './stats.js';
import { buildRecords, latestKanbanCopies, parseDateOnly, validateImportPayload } from './records.js';

const sprint = (id, name, startDate = null) => ({ id, name, startDate, endDate: null });
const bucket = (sprintId, status, type, points, count = 1) => ({ sprintId, status, type, points, count });

test('computeSprintStats folds status/type buckets into per-sprint totals', () => {
  const [s] = computeSprintStats(
    [sprint('a', 'Sprint 1')],
    [
      bucket('a', 'done', 'feature', 8, 2),
      bucket('a', 'carried_over', 'bug', 3, 1),
      bucket('a', 'dropped', 'tech_debt', 2, 1),
      bucket('a', 'done', 'mystery', 1, 1),
    ]
  );
  assert.equal(s.committed, 14);
  assert.equal(s.completed, 9);
  assert.equal(s.ticketCount, 5);
  assert.equal(s.doneCount, 3);
  assert.equal(s.carriedOverCount, 1);
  assert.equal(s.droppedCount, 1);
  assert.equal(s.completionPct, (9 / 14) * 100);
  assert.equal(s.carryoverPct, 20);
  assert.deepEqual(s.byType, { feature: 8, bug: 3, tech_debt: 2, other: 1 });
});

test('empty sprint has zero rates, not NaN', () => {
  const [s] = computeSprintStats([sprint('a', 'S1')], []);
  assert.equal(s.completionPct, 0);
  assert.equal(s.carryoverPct, 0);
});

test('sprints sort by natural name order, or by start date when all have one', () => {
  const names = (list) => sortSprintsChronologically(list).map((s) => s.name);
  assert.deepEqual(names([sprint(1, 'Sprint 10'), sprint(2, 'Sprint 2'), sprint(3, 'Sprint 9')]), ['Sprint 2', 'Sprint 9', 'Sprint 10']);
  assert.deepEqual(
    names([sprint(1, 'B', '2026-02-01'), sprint(2, 'A', '2026-03-01'), sprint(3, 'C', '2026-01-01')]),
    ['C', 'B', 'A']
  );
});

test('average velocity uses the last N completed values', () => {
  const stats = [{ completed: 1 }, { completed: 10 }, { completed: 20 }, { completed: 30 }];
  assert.equal(computeAverageVelocity(stats, 3), 20);
  assert.equal(computeAverageVelocity([], 3), 0);
  assert.equal(computeAverageVelocity(stats.slice(0, 2), 3), 5.5);
});

test('key stats come from the latest sprint', () => {
  const stats = computeSprintStats(
    [sprint('a', 'S1'), sprint('b', 'S2')],
    [bucket('a', 'done', 'feature', 5), bucket('b', 'done', 'feature', 3), bucket('b', 'carried_over', 'bug', 1)]
  );
  const key = computeKeyStats(stats);
  assert.equal(key.avgVelocity, 4);
  assert.equal(key.completionRatePct, 75);
  assert.equal(key.carryoverRatePct, 50);
  assert.equal(key.previousCompletionRatePct, 100);
  assert.deepEqual(key.latestSprint, { sprintId: 'b', sprint: 'S2' });
  assert.equal(key.currentSprint, null);

  const none = computeKeyStats([]);
  assert.equal(none.avgVelocity, 0);
  assert.equal(none.completionRatePct, null);
  assert.equal(none.latestSprint, null);
});

// Regression: a synced team's running sprint (partial numbers) and Linear's
// pre-created upcoming cycles (no tickets) used to be reported as "latest".
test('in-progress and upcoming sprints are excluded from headline numbers', () => {
  const dated = (id, startDate, endDate) => ({ id, name: id, startDate, endDate });
  const stats = computeSprintStats(
    [dated('closed', '2026-03-01', '2026-03-14'), dated('running', '2026-03-15', '2026-03-28'), dated('next', '2026-03-29', '2026-04-11')],
    [
      bucket('closed', 'done', 'feature', 8),
      bucket('closed', 'carried_over', 'feature', 2),
      bucket('running', 'done', 'feature', 1), // partial: sprint isn't over
    ],
    { today: '2026-03-20' }
  );
  assert.deepEqual(
    stats.map((s) => [s.sprintId, s.inProgress, s.upcoming]),
    [['closed', false, false], ['running', true, false], ['next', false, true]]
  );
  const key = computeKeyStats(stats);
  assert.equal(key.completionRatePct, 80);
  assert.equal(key.avgVelocity, 8);
  assert.deepEqual(key.latestSprint, { sprintId: 'closed', sprint: 'closed' });
  assert.deepEqual(key.currentSprint, { sprintId: 'running', sprint: 'running' });

  const summary = computeTeamSummary({ id: 'T', name: 'T' }, stats);
  assert.equal(summary.latest.sprintId, 'closed');
  assert.equal(summary.current.sprintId, 'running');
});

test('a sprint with no tickets is never the latest', () => {
  const stats = computeSprintStats([sprint('a', 'S1'), sprint('b', 'S2')], [bucket('a', 'done', 'bug', 3)]);
  assert.equal(computeKeyStats(stats).latestSprint.sprintId, 'a');
  assert.equal(computeOrgRollup([computeTeamSummary({ id: 'T', name: 'T' }, stats)]).avgCompletionRate, 100);
});

test('org rollup average is null when no team has a closed sprint yet', () => {
  const rollup = computeOrgRollup([computeTeamSummary({ id: 'T', name: 'T' }, [])]);
  assert.equal(rollup.avgCompletionRate, null);
  assert.equal(rollup.teamsReporting, 0);
});

test('trend compares completed points to the previous sprint', () => {
  assert.equal(computeTrend({ completed: 10 }, { completed: 5 }), 'up');
  assert.equal(computeTrend({ completed: 5 }, { completed: 10 }), 'down');
  assert.equal(computeTrend({ completed: 5 }, { completed: 5.001 }), 'flat');
  assert.equal(computeTrend({ completed: 5 }, null), 'flat');
});

test('org rollup averages latest completion across teams and counts active sprints', () => {
  const teamA = computeTeamSummary(
    { id: 'A', name: 'Alpha' },
    computeSprintStats([sprint('a1', 'S1'), sprint('a2', 'S2')], [bucket('a1', 'done', 'bug', 1), bucket('a2', 'done', 'bug', 4)])
  );
  const teamB = computeTeamSummary(
    { id: 'B', name: 'Beta' },
    computeSprintStats([sprint('b1', 'S1')], [bucket('b1', 'done', 'bug', 1), bucket('b1', 'dropped', 'bug', 1)])
  );
  const rollup = computeOrgRollup([teamB, teamA]);
  assert.equal(rollup.totalTeams, 2);
  assert.equal(rollup.totalActiveSprints, 3);
  assert.equal(rollup.avgCompletionRate, 75);
  assert.deepEqual(rollup.teamSummaries.map((t) => t.team), ['Alpha', 'Beta']);
  assert.equal(teamA.trend, 'up');
});

test('computeSingleSprintStats matches the bucketed path', () => {
  const s = computeSingleSprintStats(sprint('x', 'S'), [
    { status: 'done', type: 'bug', story_points: 2 },
    { status: 'dropped', type: 'feature', story_points: 3 },
  ]);
  assert.equal(s.committed, 5);
  assert.equal(s.completed, 2);
  assert.equal(s.droppedCount, 1);
});

test('buildRecords skips incomplete rows, dedupes, and applies value maps', () => {
  const columnMap = { team: 'T', sprint: 'S', ticket_id: 'K', story_points: 'P', status: 'St', type: 'Ty', date_completed: 'D' };
  const { records, skipped, duplicates } = buildRecords({
    columnMap,
    statusMap: { Closed: 'done' },
    typeMap: { Story: 'feature' },
    rows: [
      { T: 'A', S: '1', K: 'X-1', P: '3', St: 'Closed', Ty: 'Story', D: '2026-01-05' },
      { T: 'A', S: '1', K: 'X-1', P: '5', St: 'Closed', Ty: 'Story', D: '' }, // duplicate, last wins
      { T: 'A', S: '', K: 'X-2', P: '1' }, // no sprint
      { T: 'A', S: '1', K: 'X-3', P: 'abc', St: '???', Ty: '???', D: 'not a date' },
    ],
  });
  assert.equal(skipped, 1);
  assert.equal(duplicates, 1);
  assert.equal(records.length, 2);
  assert.deepEqual(records[0], {
    team: 'A', sprint: '1', ticket_id: 'X-1', story_points: 5, status: 'done', type: 'feature', assignee: null, date_completed: null,
  });
  assert.equal(records[1].story_points, 0);
  assert.equal(records[1].status, 'dropped');
  assert.equal(records[1].type, 'other');
  assert.equal(records[1].date_completed, null);
});

test('parseDateOnly normalizes common formats without timezone drift', () => {
  assert.equal(parseDateOnly('2026-01-22'), '2026-01-22');
  assert.equal(parseDateOnly('2026-01-22T23:30:00-08:00'), '2026-01-22');
  assert.equal(parseDateOnly('01/22/2026'), '2026-01-22');
  assert.equal(parseDateOnly('2026-02-30'), null);
  assert.equal(parseDateOnly(''), null);
});

test('validateImportPayload rejects bad input', () => {
  assert.throws(() => validateImportPayload({}), /rows must be an array/);
  assert.throws(() => validateImportPayload({ rows: [{}], columnMap: { team: 'T' } }), /missing required fields: ticket_id/);
  assert.throws(
    () => validateImportPayload({ rows: [{}], columnMap: { team: 'T', ticket_id: 'K' }, newTeams: [] }),
    /newTeams must be an object/
  );
  assert.throws(
    () => validateImportPayload({ rows: [{}], columnMap: { team: 'T', sprint: 'S', ticket_id: 'K' }, statusMap: { a: 'nope' } }),
    /not one of/
  );
});

// Regression: two rows for one kanban ticket with different completion dates
// used to land in two periods, and each copy's "moved" cleanup deleted the other.
test('latestKanbanCopies keeps one copy per kanban ticket, scrum untouched', () => {
  const rec = (team, sprint, ticket_id, date_completed, status = 'done') => ({ team, sprint, ticket_id, date_completed, status });
  const out = latestKanbanCopies(
    [
      rec('Flow', 'P1', 'F-1', '2026-01-05', 'done'),
      rec('Flow', 'P3', 'F-1', '2026-02-10', 'done'), // reopened, finished later: wins
      rec('Flow', 'P2', 'F-2', '2026-01-20', 'dropped'),
      rec('Flow', 'P2', 'F-2', '2026-01-20', 'done'), // same day: done wins
      rec('Sprints', 'S1', 'S-1', null),
      rec('Sprints', 'S2', 'S-1', null), // scrum: a ticket can sit in several sprints
    ],
    (team) => team === 'Flow'
  );
  const key = (r) => `${r.team}/${r.sprint}/${r.ticket_id}/${r.status}`;
  assert.deepEqual(out.map(key).sort(), ['Flow/P2/F-2/done', 'Flow/P3/F-1/done', 'Sprints/S1/S-1/done', 'Sprints/S2/S-1/done']);
});
