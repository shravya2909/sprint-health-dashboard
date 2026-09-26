import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  azureDevopsProvider,
  normalizeOrganization,
  readCredentials,
  mapWorkItemType,
  mapState,
  assigneeName,
  flattenIterations,
  buildAzureRecords,
} from './providers/azureDevops.js';
import { periodFor } from '../lib/periods.js';

const NOW = new Date('2026-09-20T12:00:00Z');
const CREDS = { organization: 'fabrikam', pat: 'pat123' };

const iterationTree = {
  id: 1,
  name: 'Fiber',
  structureType: 'iteration',
  path: '\\junk\\placeholder', // real API values vary; we build paths from names instead
  children: [
    { name: 'Sprint 7', path: '\\junk', attributes: { startDate: '2026-09-01T00:00:00Z', finishDate: '2026-09-14T00:00:00Z' } },
    { name: 'Sprint 8', path: '\\junk', attributes: { startDate: '2026-09-15T00:00:00Z', finishDate: '2026-09-28T00:00:00Z' } },
    { name: 'Backlog', path: '\\junk' }, // undated
    {
      name: 'Release 1',
      children: [{ name: 'Sprint 1', attributes: { startDate: '2025-01-01T00:00:00Z', finishDate: '2025-01-14T00:00:00Z' } }],
    },
  ],
};

const wi = (id, fields) => ({
  id,
  fields: {
    'System.Id': id,
    'System.WorkItemType': 'User Story',
    'System.State': 'Active',
    'System.AssignedTo': { displayName: 'Ann Lee', uniqueName: 'ann@fabrikam.com' },
    'System.IterationPath': 'Fiber\\Sprint 7',
    'Microsoft.VSTS.Scheduling.StoryPoints': 3,
    ...fields,
  },
});

test('organization accepts a bare name or a dev.azure.com / visualstudio.com URL', () => {
  assert.equal(normalizeOrganization('fabrikam'), 'fabrikam');
  assert.equal(normalizeOrganization(' https://dev.azure.com/fabrikam/Fiber/_boards '), 'fabrikam');
  assert.equal(normalizeOrganization('dev.azure.com/fabrikam'), 'fabrikam');
  assert.equal(normalizeOrganization('https://fabrikam.visualstudio.com'), 'fabrikam');
  assert.equal(normalizeOrganization('fab rikam'), null);
  assert.equal(normalizeOrganization(''), null);
});

test('readCredentials validates organization and PAT', () => {
  assert.deepEqual(readCredentials({ organization: 'https://dev.azure.com/fabrikam', pat: '  abc  ' }), { organization: 'fabrikam', pat: 'abc' });
  assert.throws(() => readCredentials({ pat: 'abc' }), /organization/);
  assert.throws(() => readCredentials({ organization: 'fabrikam' }), /personal access token/);
  assert.throws(() => readCredentials({ organization: 'fabrikam', pat: 'has space' }), /doesn't look like/);
});

test('work item types: Bug -> bug, tech-debt tag -> tech_debt, else feature', () => {
  assert.equal(mapWorkItemType('Bug', ''), 'bug');
  assert.equal(mapWorkItemType('Bug', 'tech debt'), 'bug');
  assert.equal(mapWorkItemType('User Story', 'frontend; Tech-Debt'), 'tech_debt');
  assert.equal(mapWorkItemType('Task', 'refactor'), 'tech_debt');
  assert.equal(mapWorkItemType('Task', undefined), 'feature');
  assert.equal(mapWorkItemType('Product Backlog Item', 'ux'), 'feature');
});

test('states map by category, with a name fallback', () => {
  const cats = new Map([
    ['user story\u0000accepted', 'Completed'],
    ['user story\u0000cut', 'Removed'],
    ['user story\u0000closed', 'Completed'],
    ['user story\u0000active', 'InProgress'],
  ]);
  assert.equal(mapState('User Story', 'Accepted', cats), 'done'); // custom state name
  assert.equal(mapState('User Story', 'Cut', cats), 'dropped');
  assert.equal(mapState('User Story', 'Active', cats), null);
  // No category info: standard names.
  assert.equal(mapState('Bug', 'Closed'), 'done');
  assert.equal(mapState('Product Backlog Item', 'Done'), 'done');
  assert.equal(mapState('Task', 'Removed'), 'dropped');
  assert.equal(mapState('Bug', 'Resolved'), null);
});

test('assignee from identity object or "Name <email>"', () => {
  assert.equal(assigneeName({ displayName: 'Ann Lee' }), 'Ann Lee');
  assert.equal(assigneeName('Bo Park <bo@fabrikam.com>'), 'Bo Park');
  assert.equal(assigneeName(null), null);
});

test('iteration tree flattens to work-item style paths and sprint names', () => {
  const its = flattenIterations(iterationTree);
  assert.deepEqual(
    its.map((i) => [i.path, i.name]),
    [
      ['Fiber\\Sprint 7', 'Sprint 7'],
      ['Fiber\\Sprint 8', 'Sprint 8'],
      ['Fiber\\Backlog', 'Backlog'],
      ['Fiber\\Release 1', 'Release 1'],
      ['Fiber\\Release 1\\Sprint 1', 'Release 1 / Sprint 1'],
    ]
  );
});

test('iterations: done/removed kept; open work carried over only once the iteration ended', () => {
  const { sprintType, records, sprints, stats } = buildAzureRecords({
    teamName: 'Phoenix',
    iterations: flattenIterations(iterationTree),
    stateCategories: new Map(),
    now: NOW,
    items: [
      wi(1, { 'System.State': 'Closed', 'Microsoft.VSTS.Common.ClosedDate': '2026-09-10T16:00:00Z' }),
      wi(2, { 'System.State': 'Removed', 'System.WorkItemType': 'Bug' }),
      wi(3, { 'System.State': 'Active' }), // Sprint 7 ended -> carried over
      wi(4, { 'System.IterationPath': 'Fiber\\Sprint 8' }), // current -> excluded for now
      wi(5, { 'System.IterationPath': 'fiber\\SPRINT 8', 'System.State': 'Done', 'Microsoft.VSTS.Scheduling.StoryPoints': undefined, 'Microsoft.VSTS.Scheduling.Effort': 5 }),
      wi(6, { 'System.IterationPath': 'Fiber' }), // project root: no iteration
      wi(7, { 'System.IterationPath': 'Fiber\\Backlog', 'System.State': 'Closed' }), // undated
      wi(8, { 'System.IterationPath': 'Fiber\\Release 1\\Sprint 1', 'System.State': 'Closed' }), // outside window
    ],
  });
  assert.equal(sprintType, 'scrum');
  const byId = Object.fromEntries(records.map((r) => [r.ticket_id, r]));
  assert.deepEqual(Object.keys(byId).sort(), ['1', '2', '3', '5']);
  assert.deepEqual(byId['1'], {
    team: 'Phoenix',
    ticket_id: '1',
    story_points: 3,
    type: 'feature',
    assignee: 'Ann Lee',
    sprint: 'Sprint 7',
    status: 'done',
    date_completed: '2026-09-10',
  });
  assert.equal(byId['2'].status, 'dropped');
  assert.equal(byId['2'].type, 'bug');
  assert.equal(byId['3'].status, 'carried_over');
  assert.equal(byId['5'].sprint, 'Sprint 8'); // case-insensitive path match
  assert.equal(byId['5'].story_points, 5); // Effort fallback
  assert.equal(stats.openInCurrentCycle, 1);
  assert.equal(stats.noIteration, 3);
  assert.equal(stats.sprintUnit, 'iterations');
  assert.deepEqual(
    sprints.map((s) => [s.name, s.startDate, s.endDate]),
    [['Sprint 7', '2026-09-01', '2026-09-14'], ['Sprint 8', '2026-09-15', '2026-09-28']]
  );
});

test('an iteration ends after its last day, not at midnight of it', () => {
  const iterations = [{ path: 'P\\S', name: 'S', startDate: '2026-09-07T00:00:00Z', finishDate: '2026-09-20T00:00:00Z' }];
  const item = [wi(1, { 'System.IterationPath': 'P\\S' })];
  const during = buildAzureRecords({ teamName: 'T', iterations, stateCategories: new Map(), items: item, now: new Date('2026-09-20T18:00:00Z') });
  assert.equal(during.records.length, 0);
  const after = buildAzureRecords({ teamName: 'T', iterations, stateCategories: new Map(), items: item, now: new Date('2026-09-21T00:00:01Z') });
  assert.equal(after.records[0].status, 'carried_over');
});

test('no dated iterations in use -> kanban periods by close date', () => {
  const { sprintType, records, stats } = buildAzureRecords({
    teamName: 'Ops',
    iterations: [],
    stateCategories: new Map(),
    cadenceDays: 7,
    now: NOW,
    items: [
      wi(1, { 'System.IterationPath': 'Ops', 'System.State': 'Done', 'Microsoft.VSTS.Common.ClosedDate': '2026-09-03T10:00:00Z' }),
      wi(2, { 'System.IterationPath': 'Ops', 'System.State': 'Removed', 'Microsoft.VSTS.Common.StateChangeDate': '2026-09-12T10:00:00Z' }),
      wi(3, { 'System.IterationPath': 'Ops', 'System.State': 'Active' }),
    ],
  });
  assert.equal(sprintType, 'kanban');
  assert.equal(records.length, 2);
  assert.equal(records[0].sprint, periodFor('2026-09-03T10:00:00Z', 7).name);
  assert.equal(records[1].sprint, periodFor('2026-09-12T10:00:00Z', 7).name);
  assert.equal(records[1].date_completed, null);
  assert.equal(stats.openSkipped, 1);
  assert.equal(stats.sprintUnit, 'periods');
});

// --- provider against a fake REST API ---

function fakeAzure(routes, calls = []) {
  return async (url, init) => {
    const u = new URL(url);
    calls.push({ method: init.method, path: u.pathname, query: Object.fromEntries(u.searchParams), body: init.body ? JSON.parse(init.body) : null, auth: init.headers.Authorization });
    for (const [pattern, handler] of routes) {
      const m = pattern.exec(`${init.method} ${u.pathname}`);
      if (m) {
        const out = handler({ url: u, body: init.body ? JSON.parse(init.body) : null, match: m });
        const headers = { 'Content-Type': out.contentType || 'application/json', ...(out.headers || {}) };
        return new Response(typeof out.body === 'string' ? out.body : JSON.stringify(out.body), { status: out.status || 200, headers });
      }
    }
    return new Response(JSON.stringify({ message: 'not found' }), { status: 404, headers: { 'Content-Type': 'application/json' } });
  };
}

const deps = (routes, calls) => ({ fetch: fakeAzure(routes, calls), baseUrl: 'http://fake' });

test('validateCredentials sends Basic auth and follows the projects continuation token', async () => {
  const calls = [];
  const result = await azureDevopsProvider.validateCredentials(
    CREDS,
    deps(
      [
        [
          /^GET \/fabrikam\/_apis\/projects$/,
          ({ url }) =>
            url.searchParams.get('continuationToken')
              ? { body: { value: [{ id: 'p1', name: 'Alpha' }] } }
              : { body: { value: [{ id: 'p2', name: 'Zeta', description: 'Main product' }] }, headers: { 'x-ms-continuationtoken': 'next' } },
        ],
      ],
      calls
    )
  );
  assert.equal(calls[0].auth, `Basic ${Buffer.from(':pat123').toString('base64')}`);
  assert.equal(calls[0].query['api-version'], '7.1');
  assert.deepEqual(result.teams.map((t) => t.name), ['Alpha', 'Zeta']);
  assert.equal(result.teams[1].detail, 'Main product');
  assert.equal(result.account.name, 'fabrikam');
});

test('bad PAT (401, sign-in page, redirect), unknown org, missing scope and outages give clear errors', async () => {
  const run = (out) => azureDevopsProvider.validateCredentials(CREDS, deps([[/^GET \/fabrikam\/_apis\/projects$/, () => out]]));
  await assert.rejects(run({ status: 401, body: '' , contentType: 'text/plain' }), (e) => e.code === 'INVALID_API_KEY' && e.status === 400);
  await assert.rejects(run({ status: 203, body: '<html>Sign in</html>', contentType: 'text/html' }), (e) => e.code === 'INVALID_API_KEY');
  await assert.rejects(run({ status: 200, body: '<html>Sign in</html>', contentType: 'text/html' }), (e) => e.code === 'INVALID_API_KEY');
  await assert.rejects(run({ status: 302, body: '', headers: { Location: 'https://signin' } }), (e) => e.code === 'INVALID_API_KEY');
  await assert.rejects(run({ status: 403, body: { message: 'no' } }), (e) => e.code === 'INVALID_API_KEY' && /scopes/.test(e.message));
  await assert.rejects(run({ status: 404, body: { message: 'x' } }), (e) => /organization "fabrikam" wasn't found/.test(e.message));
  await assert.rejects(run({ status: 503, body: 'down', contentType: 'text/plain' }), (e) => e.code === 'PROVIDER_UNREACHABLE');
  await assert.rejects(run({ status: 429, body: {} }), (e) => e.code === 'RATE_LIMITED');
});

test('fetchSyncData: iterations, state categories, WIQL, batched work items', async () => {
  const calls = [];
  const ids = Array.from({ length: 250 }, (_, i) => i + 1);
  const routes = [
    [/^GET \/fabrikam\/_apis\/projects\/p1$/, () => ({ body: { id: 'p1', name: 'Fiber' } })],
    [/^GET \/fabrikam\/p1\/_apis\/wit\/classificationnodes\/Iterations$/, () => ({ body: iterationTree })],
    [
      /^GET \/fabrikam\/p1\/_apis\/wit\/workitemtypes\/([^/]+)\/states$/,
      ({ match }) =>
        decodeURIComponent(match[1]) === 'Product Backlog Item'
          ? { status: 404, body: { message: 'type not in process' } }
          : { body: { value: [{ name: 'Closed', category: 'Completed' }, { name: 'Active', category: 'InProgress' }] } },
    ],
    [/^POST \/fabrikam\/p1\/_apis\/wit\/wiql$/, () => ({ body: { workItems: ids.map((id) => ({ id })) } })],
    [
      /^POST \/fabrikam\/p1\/_apis\/wit\/workitemsbatch$/,
      ({ body }) => ({ body: { value: body.ids.map((id) => wi(id, { 'System.State': id % 2 ? 'Closed' : 'Active', 'Microsoft.VSTS.Common.ClosedDate': '2026-09-10T00:00:00Z' })) } }),
    ],
  ];
  const data = await azureDevopsProvider.fetchSyncData(
    { credentials: CREDS, externalTeamId: 'p1', teamName: 'Phoenix', cadenceDays: 14, lookbackDays: 180, now: NOW },
    deps(routes, calls)
  );
  assert.equal(data.sprintType, 'scrum');
  assert.equal(data.remoteTeam.name, 'Fiber');
  assert.equal(data.records.length, 250); // odd: done; even: Active in an ended sprint -> carried over
  assert.equal(data.records.filter((r) => r.status === 'carried_over').length, 125);
  const batches = calls.filter((c) => c.path.endsWith('/workitemsbatch'));
  assert.deepEqual(batches.map((b) => b.body.ids.length), [200, 50]);
  const wiql = calls.find((c) => c.path.endsWith('/wiql'));
  assert.match(wiql.body.query, /\[System\.WorkItemType\] IN \('User Story', 'Product Backlog Item', 'Bug', 'Task'\)/);
  assert.match(wiql.body.query, /@today - 180/);
});
