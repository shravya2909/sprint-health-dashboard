// Azure DevOps provider: validates a personal access token (PAT) against an
// organization, lists its projects for the user to pick from, and turns a
// project's work items into normalized ticket records.
//
// Iterations map 1:1 to sprints (the same role as Linear cycles). If none of
// the project's recent work items sit in a dated iteration, the project is
// treated as kanban and finished work is bucketed into fixed-length periods
// by close date (server/lib/periods.js).
//
// Status mapping, from each work item type's state *category* (so Agile,
// Scrum, Basic, CMMI and custom processes all work), falling back to the state
// name if categories can't be read:
//   Completed (e.g. Closed, Done) -> done, Removed -> dropped
//   anything else, in an iteration that has ended -> carried_over
//   anything else, in the current/future iteration or none -> left out until
//     it finishes or its iteration ends
// Unlike Linear, Azure DevOps doesn't record what was unfinished when an
// iteration ended: an item moved on to the next iteration counts only there.

import { IntegrationError, ERROR_CODES } from '../errors.js';
import { periodFor } from '../../lib/periods.js';
import { DAY_MS, toYmd } from '../../lib/dates.js';
import { TECH_DEBT_PATTERN } from '../../lib/workTypes.js';

export const AZURE_DEVOPS_BASE_URL = 'https://dev.azure.com';
const API_VERSION = '7.1';
const REQUEST_TIMEOUT_MS = 30_000;
const BATCH_SIZE = 200; // workitemsbatch limit
const WIQL_MAX = 20_000; // WIQL result cap
const MAX_PROJECT_PAGES = 20;

// Default work item types. "Product Backlog Item" is the Scrum process's
// equivalent of "User Story".
export const DEFAULT_WORK_ITEM_TYPES = ['User Story', 'Product Backlog Item', 'Bug', 'Task'];

const FIELDS = [
  'System.Id',
  'System.WorkItemType',
  'System.State',
  'System.AssignedTo',
  'System.IterationPath',
  'System.Tags',
  'System.ChangedDate',
  'Microsoft.VSTS.Scheduling.StoryPoints',
  'Microsoft.VSTS.Scheduling.Effort', // Scrum process uses Effort instead of Story Points
  'Microsoft.VSTS.Common.ClosedDate',
  'Microsoft.VSTS.Common.StateChangeDate',
];


// ---------------------------------------------------------------------------
// Credentials
// ---------------------------------------------------------------------------

const ORG_RE = /^[A-Za-z0-9][A-Za-z0-9-]{0,49}$/;

// Accepts "fabrikam", "https://dev.azure.com/fabrikam/..." or
// "https://fabrikam.visualstudio.com". Returns the org name or null.
export function normalizeOrganization(raw) {
  let s = String(raw ?? '').trim();
  const devAzure = /^(?:https?:\/\/)?dev\.azure\.com\/([^/?#]+)/i.exec(s);
  const vsCom = /^(?:https?:\/\/)?([^./?#]+)\.visualstudio\.com/i.exec(s);
  if (devAzure) s = decodeURIComponent(devAzure[1]);
  else if (vsCom) s = vsCom[1];
  return ORG_RE.test(s) ? s : null;
}

function badInput(message) {
  return new IntegrationError('INVALID_INPUT', message, 400);
}

// Request body -> credentials { organization, pat }. Throws a 400 on bad input.
export function readCredentials(body) {
  const organization = normalizeOrganization(body?.organization);
  if (!organization) {
    throw badInput('Enter your Azure DevOps organization name (the part after dev.azure.com/).');
  }
  const pat = typeof body?.pat === 'string' ? body.pat.trim() : '';
  if (!pat) throw badInput('Enter a personal access token.');
  if (pat.length > 500 || /\s/.test(pat)) {
    throw badInput("That doesn't look like a personal access token. Paste it exactly as Azure DevOps showed it.");
  }
  return { organization, pat };
}

// ---------------------------------------------------------------------------
// HTTP client
// ---------------------------------------------------------------------------

// deps.fetch / deps.baseUrl are injectable for tests and for pointing at a mock.
export function createAzureClient({ organization, pat }, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const base = (deps.baseUrl || process.env.AZURE_DEVOPS_BASE_URL || AZURE_DEVOPS_BASE_URL).replace(/\/$/, '');
  const auth = `Basic ${Buffer.from(`:${pat}`).toString('base64')}`;

  // path is relative to the organization, e.g. "_apis/projects" or "{project}/_apis/wit/wiql".
  return async function request(path, { method = 'GET', body, query = {} } = {}) {
    const url = new URL(`${base}/${encodeURIComponent(organization)}/${path}`);
    for (const [k, v] of Object.entries({ ...query, 'api-version': API_VERSION })) url.searchParams.set(k, v);

    let res;
    try {
      res = await fetchImpl(url, {
        method,
        headers: { Authorization: auth, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        redirect: 'manual', // a redirect means "go sign in", i.e. the PAT wasn't accepted
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new IntegrationError(
        ERROR_CODES.PROVIDER_UNREACHABLE,
        `Couldn't reach Azure DevOps (${err.name === 'TimeoutError' ? 'timed out' : err.message}). Check the server's network connection and try again.`,
        502
      );
    }

    const isJson = (res.headers.get('content-type') || '').includes('application/json');
    const data = isJson ? await res.json().catch(() => null) : null;

    // Bad/expired PATs come back as 401, or as 203/302 to a sign-in page.
    if (res.status === 401 || res.status === 203 || (res.status >= 300 && res.status < 400) || (res.ok && !isJson)) {
      throw new IntegrationError(
        ERROR_CODES.INVALID_API_KEY,
        'Azure DevOps rejected this personal access token. Check that it was copied in full, has not expired, belongs to this organization, and has the Work Items (Read) and Project and Team (Read) scopes.',
        400
      );
    }
    if (res.status === 403) {
      throw new IntegrationError(
        ERROR_CODES.INVALID_API_KEY,
        'This personal access token is missing a permission. It needs the Work Items (Read) and Project and Team (Read) scopes.',
        400
      );
    }
    if (res.status === 404) {
      throw new IntegrationError(
        'NOT_FOUND',
        path === '_apis/projects'
          ?`Azure DevOps organization "${organization}" wasn't found. Check the spelling (it's the part after dev.azure.com/).`
          : `Azure DevOps couldn't find that resource: ${data?.message || path}`,
        400
      );
    }
    if (res.status === 429) {
      throw new IntegrationError(ERROR_CODES.RATE_LIMITED, 'Azure DevOps is rate-limiting requests. Wait a minute and try again.', 503);
    }
    if (res.status >= 500) {
      throw new IntegrationError(
        ERROR_CODES.PROVIDER_UNREACHABLE,
        `Azure DevOps is having problems right now (HTTP ${res.status}). Try again in a few minutes.`,
        502
      );
    }
    if (!res.ok || !data) {
      throw new IntegrationError(
        ERROR_CODES.PROVIDER_ERROR,
        `Azure DevOps returned an error: ${data?.message || `HTTP ${res.status}`}`,
        502
      );
    }
    return { data, headers: res.headers };
  };
}

// ---------------------------------------------------------------------------
// Mapping (pure; see azureDevops.test.js)
// ---------------------------------------------------------------------------

// Bug -> bug; otherwise tech_debt if a tag says so; otherwise feature.
export function mapWorkItemType(workItemType, tags) {
  if (String(workItemType).toLowerCase() === 'bug') return 'bug';
  const tagList = String(tags || '')
    .split(';')
    .map((t) => t.trim())
    .filter(Boolean);
  if (tagList.some((t) => TECH_DEBT_PATTERN.test(t))) return 'tech_debt';
  return 'feature';
}

// 'done' | 'dropped' | null (still open). stateCategories: Map of
// "type\0state" (lower-case) -> category, from the work item type states API.
export function mapState(workItemType, state, stateCategories = new Map()) {
  const category = stateCategories.get(`${String(workItemType).toLowerCase()}\u0000${String(state).toLowerCase()}`);
  if (category === 'Completed') return 'done';
  if (category === 'Removed') return 'dropped';
  if (category) return null;
  // Fallback: the standard processes' state names.
  if (/^(closed|done)$/i.test(state)) return 'done';
  if (/^removed$/i.test(state)) return 'dropped';
  return null;
}

// System.AssignedTo is an identity object in API 7.x ({ displayName, ... }),
// or "Name <email>" in older responses.
export function assigneeName(assignedTo) {
  if (!assignedTo) return null;
  if (typeof assignedTo === 'object') return assignedTo.displayName?.trim() || null;
  const name = String(assignedTo).replace(/\s*<[^>]*>\s*$/, '').trim();
  return name || null;
}

// Flattens the iteration tree into { path, name, startDate, finishDate }, with
// `path` built the way work items report System.IterationPath
// ("Project\Release 1\Sprint 2"), independent of the node's own `path` field.
export function flattenIterations(root) {
  const out = [];
  const walk = (node, parentPath) => {
    const path = parentPath ? `${parentPath}\\${node.name}` : node.name;
    if (parentPath) {
      out.push({
        path,
        // Sprint name: the path without the project root, e.g. "Release 1 / Sprint 2".
        name: path.split('\\').slice(1).join(' / '),
        startDate: node.attributes?.startDate ?? null,
        finishDate: node.attributes?.finishDate ?? null,
      });
    }
    for (const child of node.children || []) walk(child, path);
  };
  if (root) walk(root, '');
  return out;
}

// finishDate is the iteration's last day (midnight UTC), so it has ended once
// that whole day is over.
const iterationEnded = (it, now) => new Date(it.finishDate).getTime() + DAY_MS <= now.getTime();

// items: [{ id, fields }] from workitemsbatch.
// Returns { sprintType, records, sprints, stats }.
export function buildAzureRecords({ teamName, items, iterations, stateCategories, cadenceDays = 14, lookbackDays = 180, now = new Date() }) {
  const since = now.getTime() - lookbackDays * DAY_MS;
  const dated = new Map(
    iterations
      .filter((it) => it.startDate && it.finishDate && new Date(it.finishDate).getTime() + DAY_MS >= since)
      .map((it) => [it.path.toLowerCase(), it])
  );

  const parsed = items.map((item) => {
    const f = item.fields || {};
    const type = f['System.WorkItemType'];
    const status = mapState(type, f['System.State'], stateCategories);
    const points = f['Microsoft.VSTS.Scheduling.StoryPoints'] ?? f['Microsoft.VSTS.Scheduling.Effort'];
    return {
      iteration: dated.get(String(f['System.IterationPath'] || '').toLowerCase()) || null,
      status,
      closedAt: f['Microsoft.VSTS.Common.ClosedDate'] || null,
      finishedAt: f['Microsoft.VSTS.Common.ClosedDate'] || f['Microsoft.VSTS.Common.StateChangeDate'] || f['System.ChangedDate'] || null,
      base: {
        team: teamName,
        ticket_id: String(item.id ?? f['System.Id']),
        story_points: Number.isFinite(points) && points > 0 ? points : 0,
        type: mapWorkItemType(type, f['System.Tags']),
        assignee: assigneeName(f['System.AssignedTo']),
      },
    };
  });

  const usesIterations = parsed.some((p) => p.iteration);
  const stats = { itemsSeen: items.length, sprintUnit: usesIterations ? 'iterations' : 'periods' };

  if (usesIterations) {
    stats.openInCurrentCycle = 0;
    stats.noIteration = 0;
    const records = [];
    const used = new Map();
    for (const p of parsed) {
      if (!p.iteration) {
        stats.noIteration++;
        continue;
      }
      let status = p.status;
      if (!status) {
        if (!iterationEnded(p.iteration, now)) {
          stats.openInCurrentCycle++;
          continue;
        }
        status = 'carried_over';
      }
      used.set(p.iteration.path, p.iteration);
      records.push({
        ...p.base,
        sprint: p.iteration.name,
        status,
        date_completed: status === 'done' ? toYmd(p.closedAt) : null,
      });
    }
    // Every dated iteration in the window becomes a sprint, even one where nothing finished yet.
    const sprints = [...dated.values()]
      .filter((it) => new Date(it.startDate).getTime() <= now.getTime() || used.has(it.path))
      .map((it) => ({ name: it.name, startDate: toYmd(it.startDate), endDate: toYmd(it.finishDate) }));
    return { sprintType: 'scrum', records, sprints, stats };
  }

  // Kanban fallback: finished work bucketed by close date.
  stats.openSkipped = 0;
  const records = [];
  const sprints = new Map();
  for (const p of parsed) {
    if (!p.status || !p.finishedAt) {
      stats.openSkipped++;
      continue;
    }
    const period = periodFor(p.finishedAt, cadenceDays);
    sprints.set(period.name, period);
    records.push({
      ...p.base,
      sprint: period.name,
      status: p.status,
      date_completed: p.status === 'done' ? toYmd(p.closedAt || p.finishedAt) : null,
    });
  }
  return { sprintType: 'kanban', records, sprints: [...sprints.values()], stats };
}

// ---------------------------------------------------------------------------
// API calls
// ---------------------------------------------------------------------------

async function listProjects(request) {
  const projects = [];
  let continuationToken = null;
  for (let page = 0; page < MAX_PROJECT_PAGES; page++) {
    const { data, headers } = await request('_apis/projects', {
      query: { $top: '500', stateFilter: 'wellFormed', ...(continuationToken ? { continuationToken } : {}) },
    });
    projects.push(...(data.value || []));
    continuationToken = headers.get('x-ms-continuationtoken');
    if (!continuationToken) break;
  }
  return projects;
}

async function fetchIterations(request, projectId) {
  const { data } = await request(`${encodeURIComponent(projectId)}/_apis/wit/classificationnodes/Iterations`, {
    query: { $depth: '10' },
  });
  // Some responses wrap root nodes in { value: [...] }.
  const root = Array.isArray(data.value) ? data.value.find((n) => n.structureType === 'iteration') : data;
  return flattenIterations(root);
}

async function fetchStateCategories(request, projectId, types) {
  const categories = new Map();
  for (const type of types) {
    try {
      const { data } = await request(
        `${encodeURIComponent(projectId)}/_apis/wit/workitemtypes/${encodeURIComponent(type)}/states`
      );
      for (const s of data.value || []) {
        categories.set(`${type.toLowerCase()}\u0000${String(s.name).toLowerCase()}`, s.category);
      }
    } catch (err) {
      // A type the project's process doesn't have (e.g. "User Story" in a
      // Scrum project) 404s; skip it. Anything else is a real failure.
      if (err.code !== 'NOT_FOUND') throw err;
    }
  }
  return categories;
}

const wiqlString = (s) => `'${String(s).replace(/'/g, "''")}'`;

async function queryWorkItemIds(request, projectId, types, lookbackDays) {
  const query = [
    'SELECT [System.Id] FROM WorkItems',
    'WHERE [System.TeamProject] = @project',
    `AND [System.WorkItemType] IN (${types.map(wiqlString).join(', ')})`,
    `AND [System.ChangedDate] >= @today - ${Math.floor(lookbackDays)}`,
    'ORDER BY [System.Id]',
  ].join(' ');
  const { data } = await request(`${encodeURIComponent(projectId)}/_apis/wit/wiql`, {
    method: 'POST',
    body: { query },
    query: { $top: String(WIQL_MAX) },
  });
  const ids = (data.workItems || []).map((w) => w.id);
  if (ids.length >= WIQL_MAX) {
    throw new IntegrationError(
      ERROR_CODES.PROVIDER_ERROR,
      `This project changed more than ${WIQL_MAX} work items in the sync window; lower SYNC_LOOKBACK_DAYS.`,
      502
    );
  }
  return ids;
}

async function fetchWorkItems(request, projectId, ids) {
  const items = [];
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const { data } = await request(`${encodeURIComponent(projectId)}/_apis/wit/workitemsbatch`, {
      method: 'POST',
      body: { ids: ids.slice(i, i + BATCH_SIZE), fields: FIELDS, errorPolicy: 'omit' },
    });
    items.push(...(data.value || []).filter(Boolean));
  }
  return items;
}

// ---------------------------------------------------------------------------
// Provider interface (see ../index.js)
// ---------------------------------------------------------------------------

const toRemoteTeam = (p) => ({
  id: p.id,
  name: p.name,
  key: null,
  usesCycles: null, // only known once work items are read
  detail: p.description ? String(p.description).slice(0, 80) : null,
});

export const azureDevopsProvider = {
  id: 'azure_devops',
  label: 'Azure DevOps',
  readCredentials,

  // Non-secret account name shown in the UI.
  describeAccount: (credentials) => credentials.organization,

  // -> { account: { name }, teams: [{ id, name, key, usesCycles, detail }] } (teams = projects)
  async validateCredentials(credentials, deps) {
    const request = createAzureClient(credentials, deps);
    const projects = await listProjects(request);
    return {
      account: { name: credentials.organization, email: null },
      teams: projects.map(toRemoteTeam).sort((a, b) => a.name.localeCompare(b.name)),
    };
  },

  async getRemoteTeam(credentials, externalTeamId, deps) {
    const { teams } = await this.validateCredentials(credentials, deps);
    const team = teams.find((t) => t.id === externalTeamId);
    if (!team) {
      throw new IntegrationError(
        ERROR_CODES.UNKNOWN_REMOTE_TEAM,
        "That Azure DevOps project isn't visible to this token any more. Pick another project or reconnect with a different token.",
        400
      );
    }
    return team;
  },

  // -> { sprintType, remoteTeam, records, sprints, stats }
  async fetchSyncData(
    { credentials, externalTeamId, teamName, cadenceDays, lookbackDays, now = new Date(), workItemTypes = DEFAULT_WORK_ITEM_TYPES },
    deps
  ) {
    const request = createAzureClient(credentials, deps);
    const { data: project } = await request(`_apis/projects/${encodeURIComponent(externalTeamId)}`);
    const iterations = await fetchIterations(request, externalTeamId);
    const stateCategories = await fetchStateCategories(request, externalTeamId, workItemTypes);
    const ids = await queryWorkItemIds(request, externalTeamId, workItemTypes, lookbackDays);
    const items = await fetchWorkItems(request, externalTeamId, ids);
    return {
      remoteTeam: toRemoteTeam(project),
      ...buildAzureRecords({ teamName, items, iterations, stateCategories, cadenceDays, lookbackDays, now }),
    };
  },
};
