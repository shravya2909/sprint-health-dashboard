import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  linearProvider,
  inferTypeFromLabels,
  mapStateType,
  buildCycleRecords,
  buildPeriodRecords,
  cycleSprintName,
} from './providers/linear.js';
import { encryptSecret, decryptSecret } from './crypto.js';
import { IntegrationError } from './errors.js';
import { periodFor } from '../lib/periods.js';

const SECRET = 'x'.repeat(40);

const issue = (identifier, stateType, { cycle, estimate = 3, labels = [], assignee = 'Ann Lee', completedAt, canceledAt } = {}) => ({
  identifier,
  estimate,
  completedAt: completedAt ?? (stateType === 'completed' ? '2026-09-03T15:00:00.000Z' : null),
  canceledAt: canceledAt ?? (stateType === 'canceled' ? '2026-09-04T10:00:00.000Z' : null),
  state: { type: stateType, name: stateType },
  labels: { nodes: labels.map((name) => ({ name })) },
  assignee: assignee ? { name: assignee, displayName: assignee.split(' ')[0].toLowerCase() } : null,
  cycle: cycle ? { id: cycle } : null,
});

const NOW = new Date('2026-09-20T12:00:00Z');
const closedCycle = { id: 'c1', number: 7, name: null, startsAt: '2026-09-01T00:00:00.000Z', endsAt: '2026-09-15T00:00:00.000Z', completedAt: '2026-09-15T00:00:00.000Z' };
const activeCycle = { id: 'c2', number: 8, name: 'Launch prep', startsAt: '2026-09-15T00:00:00.000Z', endsAt: '2026-09-29T00:00:00.000Z', completedAt: null };

test('labels infer type, bug first, falling back to other', () => {
  assert.equal(inferTypeFromLabels(['Bug']), 'bug');
  assert.equal(inferTypeFromLabels(['Feature', 'Bug']), 'bug');
  assert.equal(inferTypeFromLabels(['tech-debt']), 'tech_debt');
  assert.equal(inferTypeFromLabels(['Refactor']), 'tech_debt');
  assert.equal(inferTypeFromLabels(['Improvement']), 'feature');
  assert.equal(inferTypeFromLabels(['Design', 'Q3']), 'other');
  assert.equal(inferTypeFromLabels([]), 'other');
  assert.equal(inferTypeFromLabels(['debugging']), 'other'); // "bug" inside a word doesn't count
});

test('workflow state types map to normalized statuses', () => {
  assert.equal(mapStateType('completed'), 'done');
  assert.equal(mapStateType('canceled'), 'dropped');
  for (const open of ['triage', 'backlog', 'unstarted', 'started']) assert.equal(mapStateType(open), null);
});

test('cycle records: done/dropped kept, open work carried over only once the cycle has closed', () => {
  const { records, sprints, stats } = buildCycleRecords({
    teamName: 'Phoenix',
    cycles: [closedCycle, activeCycle],
    issues: [
      issue('PHO-1', 'completed', { cycle: 'c1', labels: ['Feature'] }),
      issue('PHO-2', 'canceled', { cycle: 'c1', labels: ['Bug'] }),
      issue('PHO-3', 'started', { cycle: 'c1' }), // left in a closed cycle
      issue('PHO-4', 'started', { cycle: 'c2' }), // current cycle: excluded for now
      issue('PHO-5', 'completed', { cycle: 'c2', estimate: null, assignee: null }),
      issue('PHO-6', 'started', { cycle: 'c9' }), // cycle outside the window
    ],
    uncompletedByCycle: new Map([
      ['c1', [issue('PHO-4', 'started'), issue('PHO-3', 'started')]], // PHO-4 rolled into c2; PHO-3 already recorded
    ]),
    now: NOW,
  });

  const byId = Object.fromEntries(records.map((r) => [`${r.sprint}/${r.ticket_id}`, r]));
  assert.deepEqual(Object.keys(byId).sort(), [
    'Cycle 7/PHO-1',
    'Cycle 7/PHO-2',
    'Cycle 7/PHO-3',
    'Cycle 7/PHO-4',
    'Cycle 8 – Launch prep/PHO-5',
  ]);
  assert.deepEqual(byId['Cycle 7/PHO-1'], {
    team: 'Phoenix',
    sprint: 'Cycle 7',
    ticket_id: 'PHO-1',
    story_points: 3,
    type: 'feature',
    assignee: 'Ann Lee',
    status: 'done',
    date_completed: '2026-09-03',
  });
  assert.equal(byId['Cycle 7/PHO-2'].status, 'dropped');
  assert.equal(byId['Cycle 7/PHO-2'].type, 'bug');
  assert.equal(byId['Cycle 7/PHO-3'].status, 'carried_over');
  assert.equal(byId['Cycle 7/PHO-4'].status, 'carried_over');
  assert.equal(byId['Cycle 8 – Launch prep/PHO-5'].story_points, 0);
  assert.equal(byId['Cycle 8 – Launch prep/PHO-5'].assignee, null);
  assert.equal(stats.openInCurrentCycle, 1);
  assert.equal(stats.carriedOverAtClose, 1);
  assert.deepEqual(sprints[0], { name: 'Cycle 7', startDate: '2026-09-01', endDate: '2026-09-14' });
});

test('cycle names are stable merge keys', () => {
  assert.equal(cycleSprintName({ number: 3, name: null }), 'Cycle 3');
  assert.equal(cycleSprintName({ number: 3, name: '  ' }), 'Cycle 3');
  assert.equal(cycleSprintName({ number: 3, name: 'Beta' }), 'Cycle 3 – Beta');
});

test('periods are fixed, anchored buckets', () => {
  assert.deepEqual(periodFor('2024-01-01T00:00:00Z', 14), { name: '2024-01-01 – 2024-01-14', startDate: '2024-01-01', endDate: '2024-01-14' });
  assert.equal(periodFor('2024-01-14T23:59:59Z', 14).startDate, '2024-01-01');
  assert.equal(periodFor('2024-01-15T00:00:00Z', 14).startDate, '2024-01-15');
  assert.equal(periodFor('2026-09-03T15:00:00Z', 7).name, periodFor('2026-09-01T00:00:00Z', 7).name);
  assert.equal(periodFor('2023-12-31T12:00:00Z', 14).startDate, '2023-12-18'); // before the epoch still works
});

test('period records bucket finished work by completion/cancel date; open work is skipped', () => {
  const { records, sprints, stats } = buildPeriodRecords({
    teamName: 'Kanban Crew',
    cadenceDays: 14,
    issues: [
      issue('K-1', 'completed', { completedAt: '2026-09-03T15:00:00Z' }),
      issue('K-2', 'canceled', { canceledAt: '2026-09-20T09:00:00Z' }),
      issue('K-3', 'started'),
    ],
  });
  assert.equal(records.length, 2);
  assert.equal(stats.openSkipped, 1);
  assert.equal(records[0].sprint, periodFor('2026-09-03T15:00:00Z', 14).name);
  assert.equal(records[1].status, 'dropped');
  assert.equal(records[1].date_completed, null);
  assert.equal(sprints.length, 2);
});

test('API keys round-trip through encryption and never appear in the ciphertext', () => {
  const key = 'lin_api_supersecretvalue1234567890';
  const stored = encryptSecret(key, SECRET);
  assert.ok(!stored.includes(key));
  assert.notEqual(stored, encryptSecret(key, SECRET)); // random IV
  assert.equal(decryptSecret(stored, SECRET), key);
  assert.throws(() => decryptSecret(stored, 'y'.repeat(40)), (e) => e.code === 'KEY_UNREADABLE');
  assert.throws(() => encryptSecret(key, 'short'), (e) => e.code === 'NOT_CONFIGURED');
});

// --- provider against a fake GraphQL endpoint ---

function fakeLinear(handlers, calls = []) {
  return async (url, init) => {
    const { query, variables } = JSON.parse(init.body);
    const op = /query (\w+)/.exec(query)[1];
    calls.push({ op, variables, auth: init.headers.Authorization });
    const out = handlers[op]?.(variables, init);
    if (!out) throw new Error(`unexpected operation ${op}`);
    const { status = 200, body } = out;
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  };
}

const page = (nodes, hasNextPage = false, endCursor = null) => ({ nodes, pageInfo: { hasNextPage, endCursor } });

test('validateCredentials sends the raw key and returns sorted teams', async () => {
  const calls = [];
  const fetch = fakeLinear(
    {
      ViewerAndTeams: () => ({
        body: {
          data: {
            viewer: { id: 'u', name: 'Ann Lee', email: 'ann@example.com' },
            teams: { nodes: [{ id: 't2', name: 'Web', key: 'WEB', cyclesEnabled: false }, { id: 't1', name: 'Api', key: 'API', cyclesEnabled: true }] },
          },
        },
      }),
    },
    calls
  );
  const result = await linearProvider.validateCredentials('lin_api_abc', { fetch, url: 'http://fake' });
  assert.equal(calls[0].auth, 'lin_api_abc');
  assert.deepEqual(result.teams.map((t) => [t.name, t.usesCycles]), [['Api', true], ['Web', false]]);
  assert.equal(result.account.name, 'Ann Lee');
});

test('bad key, rate limit and network failures become clear IntegrationErrors', async () => {
  const deps = (handler) => ({ fetch: fakeLinear({ ViewerAndTeams: handler }), url: 'http://fake' });
  await assert.rejects(
    linearProvider.validateCredentials('bad', deps(() => ({ status: 400, body: { errors: [{ message: 'Authentication required, not authenticated', extensions: { code: 'AUTHENTICATION_ERROR' } }] } }))),
    (e) => e instanceof IntegrationError && e.code === 'INVALID_API_KEY' && e.status === 400
  );
  await assert.rejects(
    linearProvider.validateCredentials('k', deps(() => ({ status: 429, body: {} }))),
    (e) => e.code === 'RATE_LIMITED'
  );
  await assert.rejects(
    linearProvider.validateCredentials('k', deps(() => ({ body: { errors: [{ message: 'Field "x" is not defined' }] } }))),
    (e) => e.code === 'PROVIDER_ERROR' && /Field "x"/.test(e.message)
  );
  await assert.rejects(
    linearProvider.validateCredentials('k', { fetch: async () => { throw new TypeError('fetch failed'); }, url: 'http://fake' }),
    (e) => e.code === 'PROVIDER_UNREACHABLE'
  );
});

test('getRemoteTeam rejects a team the key cannot see', async () => {
  const fetch = fakeLinear({
    ViewerAndTeams: () => ({ body: { data: { viewer: { name: 'A' }, teams: { nodes: [{ id: 't1', name: 'Api', key: 'API', cyclesEnabled: true }] } } } }),
  });
  await assert.rejects(linearProvider.getRemoteTeam('k', 'nope', { fetch, url: 'http://fake' }), (e) => e.code === 'UNKNOWN_REMOTE_TEAM');
});

test('fetchSyncData (cycles) paginates and pulls carryover for closed cycles only', async () => {
  const calls = [];
  const fetch = fakeLinear(
    {
      Team: () => ({ body: { data: { team: { id: 't1', name: 'Api', key: 'API', cyclesEnabled: true } } } }),
      Cycles: () => ({ body: { data: { team: { cycles: page([closedCycle, activeCycle]) } } } }),
      CycleIssues: (v) => ({
        body: {
          data: {
            team: {
              issues: v.after
                ? page([issue('API-2', 'started', { cycle: 'c2' })])
                : page([issue('API-1', 'completed', { cycle: 'c1' })], true, 'cursor-1'),
            },
          },
        },
      }),
      UncompletedAtClose: (v) => ({
        body: { data: { cycle: { uncompletedIssuesUponClose: page(v.cycleId === 'c1' ? [issue('API-9', 'started')] : []) } } },
      }),
    },
    calls
  );
  const data = await linearProvider.fetchSyncData(
    { apiKey: 'k', externalTeamId: 't1', teamName: 'Phoenix', cadenceDays: 14, lookbackDays: 180, now: NOW },
    { fetch, url: 'http://fake' }
  );
  assert.equal(data.sprintType, 'scrum');
  assert.deepEqual(data.records.map((r) => `${r.sprint}/${r.ticket_id}/${r.status}`).sort(), [
    'Cycle 7/API-1/done',
    'Cycle 7/API-9/carried_over',
  ]);
  assert.equal(calls.filter((c) => c.op === 'CycleIssues').length, 2); // followed the cursor
  assert.deepEqual(calls.filter((c) => c.op === 'UncompletedAtClose').map((c) => c.variables.cycleId), ['c1']);
  assert.equal(calls.find((c) => c.op === 'Cycles').variables.since, '2026-03-24T12:00:00.000Z');
});

test('fetchSyncData (no cycles) buckets into periods', async () => {
  const fetch = fakeLinear({
    Team: () => ({ body: { data: { team: { id: 't2', name: 'Web', key: 'WEB', cyclesEnabled: false } } } }),
    FinishedIssues: () => ({ body: { data: { team: { issues: page([issue('WEB-1', 'completed', { completedAt: '2026-09-03T15:00:00Z' })]) } } } }),
  });
  const data = await linearProvider.fetchSyncData(
    { apiKey: 'k', externalTeamId: 't2', teamName: 'Web', cadenceDays: 7, lookbackDays: 30, now: NOW },
    { fetch, url: 'http://fake' }
  );
  assert.equal(data.sprintType, 'kanban');
  assert.equal(data.records[0].sprint, periodFor('2026-09-03T15:00:00Z', 7).name);
});

// Regression: Linear pre-creates upcoming cycles; as empty sprints they became
// the team's "latest" and reported 0% completion.
test('upcoming cycles with no work are not turned into sprints', () => {
  const upcoming = { id: 'c3', number: 9, name: null, startsAt: '2026-09-29T00:00:00.000Z', endsAt: '2026-10-13T00:00:00.000Z', completedAt: null };
  const { sprints } = buildCycleRecords({ teamName: 'Phoenix', cycles: [closedCycle, activeCycle, upcoming], issues: [], now: NOW });
  assert.deepEqual(sprints.map((s) => s.name), ['Cycle 7', 'Cycle 8 – Launch prep']);
});
