import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planAlertChanges, alertSeverity, alertFromFlag, sortAlerts } from './alerts.js';

const flag = (kind, streak = 3, severity = 'warning', extra = {}) => ({
  kind,
  severity,
  title: `${kind} for ${streak}`,
  detail: `${kind} detail`,
  streak,
  sprints: ['S1', 'S2'],
  ...extra,
});
const ctx = { window: 6, sprintType: 'scrum' };
const active = (id, f) => ({ id, ...alertFromFlag(f, ctx) });

test('new warning trends create alerts; positive trends never do', () => {
  const plan = planAlertChanges([], [flag('carryover'), flag('velocity', 4, 'positive')], ctx);
  assert.deepEqual(plan.create.map((a) => a.trendType), ['carryover']);
  assert.equal(plan.create[0].label, 'carryover for 3');
  assert.deepEqual(plan.create[0].details, { detail: 'carryover detail', streak: 3, sprints: ['S1', 'S2'], window: 6, sprintType: 'scrum' });
  assert.deepEqual(plan.update, []);
  assert.deepEqual(plan.resolve, []);
});

test('an unchanged active alert is left alone (no duplicate)', () => {
  const f = flag('carryover');
  const plan = planAlertChanges([active('a1', f)], [f], ctx);
  assert.deepEqual(plan, { create: [], update: [], resolve: [] });
});

test('stored details with reordered keys (as jsonb returns them) are not a change', () => {
  const f = flag('carryover');
  const stored = active('a1', f);
  const { detail, streak, sprints, window, sprintType } = stored.details;
  stored.details = { window, streak, sprints, sprintType, detail }; // different key order
  assert.deepEqual(planAlertChanges([stored], [f], ctx), { create: [], update: [], resolve: [] });
});

test('an active alert whose numbers moved is refreshed in place', () => {
  const plan = planAlertChanges([active('a1', flag('carryover', 3))], [flag('carryover', 4)], ctx);
  assert.equal(plan.create.length, 0);
  assert.equal(plan.update.length, 1);
  assert.equal(plan.update[0].id, 'a1');
  assert.equal(plan.update[0].data.details.streak, 4);
});

test('an active alert resolves when its trend stops firing', () => {
  const plan = planAlertChanges([active('a1', flag('carryover')), active('a2', flag('goal', 2))], [flag('goal', 2)], ctx);
  assert.deepEqual(plan.resolve, ['a1']);
  assert.equal(plan.create.length, 0);
});

test('an acknowledged alert stays open (and quiet) while its trend continues', () => {
  // Acknowledged-but-unresolved alerts are passed in as open: no new alert.
  const f = flag('bug_ratio');
  const plan = planAlertChanges([active('a1', f)], [f], ctx);
  assert.deepEqual(plan, { create: [], update: [], resolve: [] });
});

test('once resolved, the same trend re-triggering opens a new alert', () => {
  // Resolved alerts aren't open, so a fresh firing is a create.
  const plan = planAlertChanges([], [flag('bug_ratio')], ctx);
  assert.deepEqual(plan.create.map((a) => a.trendType), ['bug_ratio']);
});

test('duplicate active alerts for one trend are collapsed', () => {
  const f = flag('carryover');
  const plan = planAlertChanges([active('a1', f), active('a2', f)], [f], ctx);
  assert.deepEqual(plan.resolve, ['a2']);
  assert.equal(plan.create.length, 0);
});

test('severity escalates to critical two sprints past the trigger', () => {
  assert.equal(alertSeverity(flag('carryover', 3)), 'warning'); // trigger 3
  assert.equal(alertSeverity(flag('carryover', 5)), 'critical');
  assert.equal(alertSeverity(flag('velocity', 2)), 'warning'); // trigger 2
  assert.equal(alertSeverity(flag('velocity', 4)), 'critical');
  assert.equal(alertSeverity(flag('goal', 3)), 'warning'); // trigger 2
  assert.equal(alertSeverity(flag('goal', 4)), 'critical');
});

test('sortAlerts: critical first, then newest', () => {
  const sorted = sortAlerts([
    { id: 'a', severity: 'warning', createdAt: '2026-09-03T00:00:00Z' },
    { id: 'b', severity: 'critical', createdAt: '2026-09-01T00:00:00Z' },
    { id: 'c', severity: 'warning', createdAt: '2026-09-05T00:00:00Z' },
  ]);
  assert.deepEqual(sorted.map((a) => a.id), ['b', 'c', 'a']);
});
