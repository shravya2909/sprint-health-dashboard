import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planPeriodRebuild } from './kanbanPeriods.js';
import { periodFor } from './periods.js';
import { buildRecords, missingColumnsFor, teamNamesInRows } from './records.js';
import { validateNewTeam, validateNewTeamSettings, needsPeriodRebuild } from './teamSettings.js';
import { computeSprintStats, computeKeyStats } from './stats.js';

const d = (ymd) => new Date(`${ymd}T00:00:00Z`);

test('periodFor buckets dates into fixed windows of the cadence', () => {
  assert.deepEqual(periodFor('2026-09-01T00:00:00Z', 14), {
    name: '2026-08-24 – 2026-09-06',
    startDate: '2026-08-24',
    endDate: '2026-09-06',
  });
  // Last day of a period stays in it; the next day starts the next one.
  assert.equal(periodFor('2026-09-06T00:00:00Z', 14).startDate, '2026-08-24');
  assert.equal(periodFor('2026-09-07T00:00:00Z', 14).startDate, '2026-09-07');
  assert.equal(periodFor('2026-09-03T00:00:00Z', 7).name, '2026-08-31 – 2026-09-06');
});

test('buildRecords buckets kanban rows by completion date and ignores their sprint column', () => {
  const columnMap = { team: 'T', sprint: 'S', ticket_id: 'K', story_points: 'P', status: 'St', type: 'Ty', date_completed: 'D' };
  const teamModes = new Map([
    ['Flow', { sprintType: 'kanban', sprintCadenceDays: 14 }],
    ['Core', { sprintType: 'scrum', sprintCadenceDays: 14 }],
  ]);
  const { records, skipped, skippedNoDate, periodDates } = buildRecords(
    {
      columnMap,
      statusMap: { Done: 'done' },
      typeMap: { Bug: 'bug' },
      rows: [
        { T: 'Flow', S: 'ignored', K: 'F-1', P: '3', St: 'Done', Ty: 'Bug', D: '2026-09-01' },
        { T: 'Flow', S: '', K: 'F-2', P: '2', St: 'Done', Ty: 'Bug', D: '2026-09-15' },
        { T: 'Flow', S: '', K: 'F-3', P: '1', St: 'Done', Ty: 'Bug', D: '' }, // kanban, no date
        { T: 'Core', S: 'Sprint 7', K: 'C-1', P: '5', St: 'Done', Ty: 'Bug', D: '' },
        { T: 'Core', S: '', K: 'C-2', P: '5', St: 'Done', Ty: 'Bug', D: '2026-09-01' }, // scrum, no sprint
      ],
    },
    teamModes
  );
  assert.equal(skipped, 2);
  assert.equal(skippedNoDate, 1);
  assert.deepEqual(
    records.map((r) => [r.ticket_id, r.sprint]),
    [
      ['F-1', '2026-08-24 – 2026-09-06'],
      ['F-2', '2026-09-07 – 2026-09-20'],
      ['C-1', 'Sprint 7'],
    ]
  );
  assert.deepEqual(periodDates.get('Flow\u00002026-09-07 – 2026-09-20'), { startDate: '2026-09-07', endDate: '2026-09-20' });
  assert.equal(periodDates.size, 2);
});

test('missingColumnsFor requires sprint only for scrum and date_completed only for kanban', () => {
  assert.deepEqual(missingColumnsFor({ team: 'T', ticket_id: 'K' }, ['kanban']), ['date_completed']);
  assert.deepEqual(missingColumnsFor({ team: 'T', ticket_id: 'K', date_completed: 'D' }, ['kanban']), []);
  assert.deepEqual(missingColumnsFor({ team: 'T', ticket_id: 'K' }, ['scrum']), ['sprint']);
  assert.deepEqual(missingColumnsFor({ team: 'T', ticket_id: 'K' }, ['scrum', 'kanban']), ['sprint', 'date_completed']);
  assert.deepEqual(teamNamesInRows([{ T: ' A ' }, { T: 'B' }, { T: '' }, null, { T: 'A' }], { team: 'T' }), ['A', 'B']);
});

test('new teams must pick a way of working; scrum must also give a sprint length', () => {
  assert.deepEqual(validateNewTeam({ name: ' Flow ', sprintType: 'kanban' }), {
    name: 'Flow',
    sprintType: 'kanban',
    sprintCadenceDays: 14,
  });
  assert.deepEqual(validateNewTeam({ name: 'Core', sprintType: 'scrum', sprintCadenceDays: 10 }), {
    name: 'Core',
    sprintType: 'scrum',
    sprintCadenceDays: 10,
  });
  assert.throws(() => validateNewTeam({ name: 'Core', sprintType: 'scrum' }), /required for scrum/);
  assert.throws(() => validateNewTeam({ name: 'Core' }), /sprintType is required/);
  assert.throws(() => validateNewTeam({ sprintType: 'kanban' }), /name must be/);
  assert.throws(() => validateNewTeam({ name: 'X', sprintType: 'kanban', extra: 1 }), /Unknown field/);
  assert.throws(() => validateNewTeamSettings('kanban', { label: 'new team "X"' }), /new team "X" must be an object/);
});

test('needsPeriodRebuild fires on switching to kanban or changing a kanban period length', () => {
  const scrum = { sprintType: 'scrum', sprintCadenceDays: 14 };
  const kanban = { sprintType: 'kanban', sprintCadenceDays: 14 };
  assert.equal(needsPeriodRebuild(scrum, { sprintType: 'kanban' }), true);
  assert.equal(needsPeriodRebuild(scrum, { sprintCadenceDays: 7 }), false);
  assert.equal(needsPeriodRebuild(kanban, { sprintCadenceDays: 7 }), true);
  assert.equal(needsPeriodRebuild(kanban, { sprintCadenceDays: 14 }), false);
  assert.equal(needsPeriodRebuild(kanban, { name: 'Renamed' }), false);
  assert.equal(needsPeriodRebuild(kanban, { sprintType: 'scrum' }), false);
});

test('planPeriodRebuild keeps one copy per ticket, in the period it finished', () => {
  const tickets = [
    // Carried over in one sprint, done in the next: only the done copy counts.
    { id: 'a1', sprintId: 's1', ticketId: 'X-1', dateCompleted: null, status: 'carried_over', updatedAt: d('2026-09-01') },
    { id: 'a2', sprintId: 's2', ticketId: 'X-1', dateCompleted: d('2026-09-15'), status: 'done', updatedAt: d('2026-09-15') },
    // Two dated copies: latest completion wins.
    { id: 'b1', sprintId: 's1', ticketId: 'X-2', dateCompleted: d('2026-09-02'), status: 'done', updatedAt: d('2026-09-02') },
    { id: 'b2', sprintId: 's2', ticketId: 'X-2', dateCompleted: d('2026-09-20'), status: 'done', updatedAt: d('2026-09-20') },
    // Never finished: stays put.
    { id: 'c1', sprintId: 's2', ticketId: 'X-3', dateCompleted: null, status: 'carried_over', updatedAt: d('2026-09-20') },
  ];
  const plan = planPeriodRebuild(tickets, 14);
  assert.deepEqual([...plan.targetPeriodById], [
    ['a2', '2026-09-07 – 2026-09-20'],
    ['b2', '2026-09-07 – 2026-09-20'],
  ]);
  assert.deepEqual(plan.deleteIds.sort(), ['a1', 'b1']);
  assert.equal(plan.undatedCount, 1);
  assert.deepEqual(plan.periods, [{ name: '2026-09-07 – 2026-09-20', startDate: '2026-09-07', endDate: '2026-09-20' }]);

  // Idempotent: planning again over the result changes nothing.
  const after = [
    { ...tickets[1], sprintId: 'p' },
    { ...tickets[3], sprintId: 'p' },
    tickets[4],
  ];
  const again = planPeriodRebuild(after, 14);
  assert.deepEqual(again.deleteIds, []);
  assert.equal(again.targetPeriodById.size, 2);
});

test('velocity, completion and carryover work unchanged on kanban periods', () => {
  // Periods are dated sprints, so they sort chronologically regardless of name.
  const periods = [
    { id: 'p2', name: '2026-09-14 – 2026-09-27', startDate: '2026-09-14', endDate: '2026-09-27' },
    { id: 'p1', name: '2026-08-31 – 2026-09-13', startDate: '2026-08-31', endDate: '2026-09-13' },
  ];
  const buckets = [
    { sprintId: 'p1', status: 'done', type: 'feature', points: 8, count: 2 },
    { sprintId: 'p2', status: 'done', type: 'bug', points: 6, count: 2 },
    { sprintId: 'p2', status: 'carried_over', type: 'feature', points: 4, count: 1 },
    { sprintId: 'p2', status: 'dropped', type: 'other', points: 2, count: 1 },
  ];
  // Pinned after both periods end, so neither counts as in progress.
  const stats = computeSprintStats(periods, buckets, { today: '2026-10-15' });
  assert.deepEqual(stats.map((s) => s.sprintId), ['p1', 'p2']);
  assert.equal(stats[1].completed, 6);
  assert.equal(stats[1].committed, 12);
  assert.equal(stats[1].completionPct, 50);
  assert.equal(stats[1].carryoverPct, 25);
  const key = computeKeyStats(stats);
  assert.equal(key.avgVelocity, 7);
  assert.equal(key.completionRatePct, 50);
});
