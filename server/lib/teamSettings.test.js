import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateTeamPatch, syncConflict } from './teamSettings.js';
import { toYmd } from './dates.js';

test('validateTeamPatch accepts partial updates and rejects bad input', () => {
  assert.deepEqual(validateTeamPatch({ sprintType: 'kanban' }), { sprintType: 'kanban' });
  assert.deepEqual(validateTeamPatch({ sprintCadenceDays: 7 }), { sprintCadenceDays: 7 });
  assert.throws(() => validateTeamPatch({}), /Nothing to update/);
  assert.throws(() => validateTeamPatch({ sprintType: 'waterfall' }), /sprintType must be one of/);
  assert.throws(() => validateTeamPatch({ sprintCadenceDays: '14' }), /whole number/);
  assert.throws(() => validateTeamPatch({ sprintCadenceDays: 0 }), /whole number/);
  assert.throws(() => validateTeamPatch({ sprintCadenceDays: 91 }), /whole number/);
  assert.throws(() => validateTeamPatch({ sprintCadenceDays: 1.5 }), /whole number/);
  assert.deepEqual(validateTeamPatch({ name: '  Payments  ' }), { name: 'Payments' });
  assert.throws(() => validateTeamPatch({ name: '   ' }), /non-empty/);
  assert.throws(() => validateTeamPatch({ name: 'x'.repeat(101) }), /at most 100/);
  assert.throws(() => validateTeamPatch({ color: 'red' }), /Unknown field/);
  assert.throws(() => validateTeamPatch([]), /JSON object/);
});

test('synced teams cannot change what the sync owns', () => {
  const synced = { syncProvider: 'linear', sprintType: 'scrum', sprintCadenceDays: 14 };
  assert.match(syncConflict(synced, { sprintType: 'kanban' }), /sets its sprint type/);
  assert.equal(syncConflict(synced, { sprintType: 'scrum' }), null); // no-op change is fine
  assert.equal(syncConflict(synced, { sprintCadenceDays: 7 }), null); // scrum cadence doesn't key anything
  const syncedKanban = { ...synced, sprintType: 'kanban' };
  assert.match(syncConflict(syncedKanban, { sprintCadenceDays: 7 }), /keyed by the current period length/);
  assert.equal(syncConflict({ ...synced, syncProvider: null }, { sprintType: 'kanban', sprintCadenceDays: 7 }), null);
});

test('toYmd handles Dates, ISO strings and null', () => {
  assert.equal(toYmd(new Date(Date.UTC(2026, 0, 5))), '2026-01-05');
  assert.equal(toYmd('2026-09-03T23:30:00Z'), '2026-09-03');
  assert.equal(toYmd(null), null);
});
