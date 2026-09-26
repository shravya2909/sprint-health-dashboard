import { test } from 'node:test';
import assert from 'node:assert/strict';
import { computePeopleStats, parsePeopleWindow, toPersonSummary, toPersonDetail } from './people.js';
import { computeOrgBenchmarks, percentileRank, median, velocityVariationPct } from './benchmarks.js';
import { computeSprintStats, computeTeamSummary } from './stats.js';

const sprint = (id, name) => ({ id, name, startDate: null, endDate: null });
let seq = 0;
const ticket = (sprintId, assignee, status, type, points) => ({
  sprintId,
  ticket_id: `T-${++seq}`,
  story_points: points,
  status,
  type,
  assignee,
  date_completed: null,
});

const sprints = [sprint('s1', 'Sprint 1'), sprint('s2', 'Sprint 2'), sprint('s3', 'Sprint 3')];

test('computePeopleStats aggregates per person, sorted by name', () => {
  const { people, window } = computePeopleStats(sprints, [
    ticket('s1', 'Zoe', 'done', 'feature', 3),
    ticket('s1', 'ann', 'done', 'bug', 2),
    ticket('s2', 'ann', 'done', 'feature', 6),
    ticket('s2', 'ann', 'carried_over', 'bug', 5),
    ticket('s3', 'ann', 'dropped', 'feature', 1),
    ticket('s3', 'Bo', 'done', 'mystery', 4),
  ]);
  assert.equal(window, 3);
  assert.deepEqual(people.map((p) => p.name), ['ann', 'Bo', 'Zoe']); // case-insensitive name order

  const ann = people[0];
  assert.equal(ann.ticketCount, 4);
  assert.equal(ann.assignedPoints, 14);
  assert.equal(ann.completedPoints, 8);
  assert.equal(ann.activeSprints, 3);
  assert.equal(ann.avgCompletedPerSprint, 8 / 3);
  assert.equal(ann.carriedOverCount, 1);
  assert.equal(ann.droppedCount, 1);
  assert.equal(ann.carryoverCount, 2);
  assert.deepEqual(
    ann.typeBreakdown.map((t) => [t.type, t.points, t.pct]),
    [['feature', 6, 75], ['bug', 2, 25], ['tech_debt', 0, 0], ['other', 0, 0]]
  );
  assert.deepEqual(ann.history.map((h) => [h.sprint, h.assigned, h.completed]), [
    ['Sprint 1', 2, 2],
    ['Sprint 2', 11, 6],
    ['Sprint 3', 1, 0],
  ]);
  // Unknown types count as "other".
  assert.equal(people[1].typeBreakdown.find((t) => t.type === 'other').points, 4);
});

test('average is over the sprints the person had tickets in', () => {
  const { people } = computePeopleStats(sprints, [ticket('s3', 'New', 'done', 'feature', 5)]);
  assert.equal(people[0].activeSprints, 1);
  assert.equal(people[0].avgCompletedPerSprint, 5);
});

test('unassigned and blank assignees are excluded without crashing', () => {
  const { people } = computePeopleStats(sprints, [
    ticket('s1', null, 'done', 'feature', 3),
    ticket('s1', '   ', 'done', 'feature', 3),
    ticket('s1', undefined, 'done', 'feature', 3),
    ticket('s1', ' Ann ', 'done', 'feature', 1),
  ]);
  assert.deepEqual(people.map((p) => p.name), ['Ann']);
});

test('only the last N sprints count', () => {
  const { people, sprints: inWindow } = computePeopleStats(
    sprints,
    [ticket('s1', 'Ann', 'done', 'feature', 3), ticket('s3', 'Ann', 'done', 'feature', 2), ticket('s1', 'Old', 'done', 'bug', 1)],
    { window: 2 }
  );
  assert.deepEqual(inWindow.map((s) => s.sprint), ['Sprint 2', 'Sprint 3']);
  assert.deepEqual(people.map((p) => p.name), ['Ann']);
  assert.equal(people[0].completedPoints, 2);
});

test('person with nothing completed has null type percentages, not NaN', () => {
  const { people } = computePeopleStats(sprints, [ticket('s1', 'Ann', 'carried_over', 'bug', 3)]);
  assert.ok(people[0].typeBreakdown.every((t) => t.pct === null));
});

test('summary drops tickets; detail adds the carryover ticket list', () => {
  const { people } = computePeopleStats(sprints, [
    ticket('s2', 'Ann', 'carried_over', 'bug', 3),
    ticket('s1', 'Ann', 'done', 'bug', 1),
  ]);
  assert.equal('tickets' in toPersonSummary(people[0]), false);
  const detail = toPersonDetail(people[0]);
  assert.deepEqual(detail.tickets.map((t) => t.sprint), ['Sprint 1', 'Sprint 2']); // oldest sprint first
  assert.equal(detail.carryoverTickets.length, 1);
  assert.equal('sprintOrder' in detail.tickets[0], false);
});

test('parsePeopleWindow accepts 1..24 and defaults to 6', () => {
  assert.equal(parsePeopleWindow(undefined), 6);
  assert.equal(parsePeopleWindow('1'), 1);
  assert.equal(parsePeopleWindow('0'), null);
  assert.equal(parsePeopleWindow('x'), null);
});

// --- benchmarks ---

test('percentileRank: share of other teams this one beats, ties count half', () => {
  assert.equal(percentileRank(80, [60, 70, 90], true), (2 / 3) * 100);
  assert.equal(percentileRank(10, [20, 30], false), 100); // lower is better
  assert.equal(percentileRank(50, [50, 40], true), 75);
  assert.equal(percentileRank(50, [], true), null);
  assert.equal(percentileRank(null, [1, 2], true), null);
});

test('median ignores nulls', () => {
  assert.equal(median([3, null, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
  assert.equal(median([null]), null);
});

test('velocityVariationPct needs 3 sprints with tickets', () => {
  const stats = (vals) => vals.map((completed) => ({ completed, ticketCount: 1 }));
  assert.equal(velocityVariationPct(stats([10, 10])), null);
  assert.equal(velocityVariationPct(stats([10, 10, 10])), 0);
  assert.equal(Math.round(velocityVariationPct(stats([5, 10, 15]))), 41);
  assert.equal(velocityVariationPct(stats([0, 0, 0])), null);
});

function teamSummary(id, name, sprintData) {
  const ss = sprintData.map((_, i) => sprint(`${id}${i}`, `Sprint ${i + 1}`));
  const buckets = sprintData.flatMap(([done, carried], i) => [
    { sprintId: `${id}${i}`, status: 'done', type: 'feature', points: done, count: done },
    { sprintId: `${id}${i}`, status: 'carried_over', type: 'bug', points: carried, count: carried },
  ]);
  return computeTeamSummary({ id, name, sprintType: 'scrum' }, computeSprintStats(ss, buckets));
}

test('computeOrgBenchmarks gives raw values, percentiles and medians', () => {
  const result = computeOrgBenchmarks([
    teamSummary('c', 'Condor', [[10, 0], [10, 0], [10, 0], [10, 0], [10, 0]]), // 100% done, steady
    teamSummary('a', 'Albatross', [[8, 2], [6, 4]]), // 60% latest, too few sprints for variation
    teamSummary('b', 'Bittern', [[9, 1], [20, 0], [5, 5]]), // 50% latest, volatile
  ]);
  assert.deepEqual(result.teams.map((t) => t.team), ['Albatross', 'Bittern', 'Condor']); // name order
  const [a, b, c] = result.teams;

  assert.equal(c.completionPct.value, 100);
  assert.equal(c.completionPct.percentile, 100);
  assert.equal(c.completionPct.vsMedian, 'above');
  assert.equal(a.completionPct.value, 60);
  assert.equal(a.completionPct.percentile, 50);
  assert.equal(a.completionPct.vsMedian, 'at');
  assert.equal(b.completionPct.percentile, 0);
  assert.equal(result.medians.completionPct, 60);

  // Carryover: lower is better.
  assert.equal(c.carryoverPct.percentile, 100);
  assert.equal(b.carryoverPct.percentile, 0);

  // Variation: Albatross has only 2 sprints -> null, excluded from others' ranks.
  assert.equal(a.velocityVariationPct.value, null);
  assert.equal(a.velocityVariationPct.percentile, null);
  assert.equal(c.velocityVariationPct.value, 0);
  assert.equal(c.velocityVariationPct.percentile, 100);
  assert.equal(b.velocityVariationPct.percentile, 0);

  assert.equal(c.velocityTrend, 'stable_or_improving');
  assert.equal(c.latestSprint.sprint, 'Sprint 5');
});

test('single team has values but no percentile', () => {
  const { teams } = computeOrgBenchmarks([teamSummary('x', 'Solo', [[5, 5]])]);
  assert.equal(teams[0].completionPct.value, 50);
  assert.equal(teams[0].completionPct.percentile, null);
});
