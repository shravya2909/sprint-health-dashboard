// Linear provider: validates a personal API key, lists the Linear teams it can
// see, and turns a Linear team's issues into normalized ticket records.
//
// Linear Cycles map 1:1 to sprints. Teams without cycles are treated as kanban:
// issues are bucketed into fixed-length periods by the date they finished
// (server/lib/periods.js).
//
// Status mapping (from the workflow state's `type`):
//   completed -> done, canceled -> dropped
//   anything else, in a cycle that has ended -> carried_over
//   anything else, in the current cycle (or with no cycle) -> left out until
//     it finishes or its cycle closes
// For closed cycles, Linear's `uncompletedIssuesUponClose` also records issues
// that were unfinished at close and have since moved to a later cycle, so
// carryover is counted in the cycle it happened in.

import { IntegrationError, ERROR_CODES } from '../errors.js';
import { periodFor } from '../../lib/periods.js';
import { DAY_MS, toYmd } from '../../lib/dates.js';
import { BUG_PATTERN, TECH_DEBT_PATTERN, FEATURE_PATTERN } from '../../lib/workTypes.js';

export const LINEAR_API_URL = 'https://api.linear.app/graphql';
const PAGE_SIZE = 100;
const MAX_PAGES = 100; // 10k issues per query: a safety stop, not an expected size
const REQUEST_TIMEOUT_MS = 30_000;

// ---------------------------------------------------------------------------
// GraphQL client
// ---------------------------------------------------------------------------

function isAuthError(status, errors) {
  if (status === 401 || status === 403) return true;
  return (errors || []).some(
    (e) =>
      ['AUTHENTICATION_ERROR', 'FORBIDDEN'].includes(e?.extensions?.code) ||
      /authenticat|api key|unauthori/i.test(e?.message || '')
  );
}

function isRateLimited(status, errors) {
  return status === 429 || (errors || []).some((e) => e?.extensions?.code === 'RATELIMITED');
}

// deps.fetch / deps.url are injectable for tests and for pointing at a mock.
export function createLinearClient(apiKey, deps = {}) {
  const fetchImpl = deps.fetch || globalThis.fetch;
  const url = deps.url || process.env.LINEAR_API_URL || LINEAR_API_URL;

  return async function query(document, variables = {}) {
    let res;
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: apiKey },
        body: JSON.stringify({ query: document, variables }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (err) {
      throw new IntegrationError(
        ERROR_CODES.PROVIDER_UNREACHABLE,
        `Couldn't reach Linear (${err.name === 'TimeoutError' ? 'timed out' : err.message}). Check the server's network connection and try again.`,
        502
      );
    }

    let body = null;
    try {
      body = await res.json();
    } catch {
      // fall through: handled by the status checks below
    }
    const errors = body?.errors;

    if (isAuthError(res.status, errors)) {
      throw new IntegrationError(
        ERROR_CODES.INVALID_API_KEY,
        'Linear rejected this API key. Check that it was copied in full and hasn\'t been revoked (Linear → Settings → Security & access → Personal API keys).',
        400
      );
    }
    if (isRateLimited(res.status, errors)) {
      throw new IntegrationError(ERROR_CODES.RATE_LIMITED, 'Linear is rate-limiting requests. Wait a minute and try again.', 503);
    }
    if (res.status >= 500) {
      throw new IntegrationError(
        ERROR_CODES.PROVIDER_UNREACHABLE,
        `Linear is having problems right now (HTTP ${res.status}). Try again in a few minutes.`,
        502
      );
    }
    if (!res.ok || errors?.length || !body?.data) {
      const detail = errors?.map((e) => e.message).join('; ') || `HTTP ${res.status}`;
      throw new IntegrationError(ERROR_CODES.PROVIDER_ERROR, `Linear returned an error: ${detail}`, 502);
    }
    return body.data;
  };
}

// Follows Relay-style pagination. getConnection(data) -> { nodes, pageInfo }.
async function paginate(query, document, variables, getConnection) {
  const nodes = [];
  let after = null;
  for (let page = 0; page < MAX_PAGES; page++) {
    const connection = getConnection(await query(document, { ...variables, after }));
    nodes.push(...connection.nodes);
    if (!connection.pageInfo?.hasNextPage) return nodes;
    after = connection.pageInfo.endCursor;
  }
  throw new IntegrationError(
    ERROR_CODES.PROVIDER_ERROR,
    `Linear returned more than ${MAX_PAGES * PAGE_SIZE} issues for one query; narrow the sync window.`,
    502
  );
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

const ISSUE_FIELDS = `
  identifier
  estimate
  completedAt
  canceledAt
  state { type name }
  labels(first: 25) { nodes { name } }
  assignee { name displayName }
  cycle { id }
`;

const VIEWER_AND_TEAMS = `
  query ViewerAndTeams {
    viewer { id name email }
    teams(first: 250) { nodes { id name key cyclesEnabled } }
  }
`;

const TEAM = `
  query Team($id: String!) {
    team(id: $id) { id name key cyclesEnabled }
  }
`;

const CYCLES = `
  query Cycles($teamId: String!, $since: DateTimeOrDuration!, $after: String) {
    team(id: $teamId) {
      cycles(first: ${PAGE_SIZE}, after: $after, filter: { endsAt: { gt: $since } }) {
        nodes { id number name startsAt endsAt completedAt }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const CYCLE_ISSUES = `
  query CycleIssues($teamId: String!, $since: DateTimeOrDuration!, $after: String) {
    team(id: $teamId) {
      issues(first: ${PAGE_SIZE}, after: $after, filter: { cycle: { endsAt: { gt: $since } } }) {
        nodes { ${ISSUE_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const UNCOMPLETED_AT_CLOSE = `
  query UncompletedAtClose($cycleId: String!, $after: String) {
    cycle(id: $cycleId) {
      uncompletedIssuesUponClose(first: ${PAGE_SIZE}, after: $after) {
        nodes { ${ISSUE_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

const FINISHED_ISSUES = `
  query FinishedIssues($teamId: String!, $since: DateTimeOrDuration!, $after: String) {
    team(id: $teamId) {
      issues(
        first: ${PAGE_SIZE}
        after: $after
        filter: { or: [{ completedAt: { gt: $since } }, { canceledAt: { gt: $since } }] }
      ) {
        nodes { ${ISSUE_FIELDS} }
        pageInfo { hasNextPage endCursor }
      }
    }
  }
`;

// ---------------------------------------------------------------------------
// Mapping (pure; see linear.test.js)
// ---------------------------------------------------------------------------


// First matching rule wins, so an issue labelled both "Bug" and "Feature" is a bug.
const TYPE_RULES = [
  { type: 'bug', pattern: BUG_PATTERN },
  { type: 'tech_debt', pattern: TECH_DEBT_PATTERN },
  { type: 'feature', pattern: FEATURE_PATTERN },
];

export function inferTypeFromLabels(labelNames) {
  const names = labelNames.map((n) => String(n).toLowerCase());
  for (const { type, pattern } of TYPE_RULES) {
    if (names.some((n) => pattern.test(n))) return type;
  }
  return 'other';
}

// 'done' | 'dropped' | null (still open)
export function mapStateType(stateType) {
  if (stateType === 'completed') return 'done';
  if (stateType === 'canceled') return 'dropped';
  return null;
}

function baseRecord(issue, teamName, sprintName) {
  return {
    team: teamName,
    sprint: sprintName,
    ticket_id: issue.identifier,
    story_points: Number.isFinite(issue.estimate) && issue.estimate > 0 ? issue.estimate : 0,
    type: inferTypeFromLabels((issue.labels?.nodes || []).map((l) => l.name)),
    assignee: issue.assignee?.name?.trim() || issue.assignee?.displayName?.trim() || null,
  };
}

export function cycleSprintName(cycle) {
  const custom = cycle.name?.trim();
  return custom ? `Cycle ${cycle.number} – ${custom}` : `Cycle ${cycle.number}`;
}

const cycleClosed = (cycle, now) => Boolean(cycle.completedAt) || new Date(cycle.endsAt).getTime() <= now.getTime();

// cycles: team cycles in the window. issues: issues whose cycle is in the
// window. uncompletedByCycle: Map cycleId -> issues unfinished when it closed.
// Returns { records, sprints: [{ name, startDate, endDate }], stats }.
export function buildCycleRecords({ teamName, cycles, issues, uncompletedByCycle = new Map(), now = new Date() }) {
  const cycleById = new Map(cycles.map((c) => [c.id, c]));
  const records = new Map(); // "sprint\0identifier" -> record
  const stats = { issuesSeen: issues.length, openInCurrentCycle: 0, carriedOverAtClose: 0 };

  for (const issue of issues) {
    const cycle = cycleById.get(issue.cycle?.id);
    if (!cycle) continue;
    const sprint = cycleSprintName(cycle);
    let status = mapStateType(issue.state?.type);
    if (!status) {
      if (!cycleClosed(cycle, now)) {
        stats.openInCurrentCycle++;
        continue;
      }
      status = 'carried_over';
    }
    records.set(`${sprint}\u0000${issue.identifier}`, {
      ...baseRecord(issue, teamName, sprint),
      status,
      date_completed: status === 'done' ? toYmd(issue.completedAt) : null,
    });
  }

  // Unfinished at close, and since moved on (or still sitting there): that's
  // carryover for the closed cycle. The issue's current record wins if it's
  // still attached to the same cycle.
  for (const [cycleId, uncompleted] of uncompletedByCycle) {
    const cycle = cycleById.get(cycleId);
    if (!cycle) continue;
    const sprint = cycleSprintName(cycle);
    for (const issue of uncompleted) {
      const key = `${sprint}\u0000${issue.identifier}`;
      if (records.has(key)) continue;
      records.set(key, { ...baseRecord(issue, teamName, sprint), status: 'carried_over', date_completed: null });
      stats.carriedOverAtClose++;
    }
  }

  // Linear pre-creates upcoming cycles. Like the Azure DevOps provider, only
  // cycles that have started become sprints (unless work already sits in one).
  const usedSprints = new Set([...records.values()].map((r) => r.sprint));
  const sprints = cycles
    .filter((c) => new Date(c.startsAt).getTime() <= now.getTime() || usedSprints.has(cycleSprintName(c)))
    .map((c) => ({
      name: cycleSprintName(c),
      startDate: toYmd(c.startsAt),
      // endsAt is the exclusive boundary; the last day of the cycle is the day before.
      endDate: toYmd(new Date(new Date(c.endsAt).getTime() - 1).toISOString()),
    }));
  return { records: [...records.values()], sprints, stats };
}

// Kanban: finished issues bucketed into periods by completion/cancel date.
export function buildPeriodRecords({ teamName, issues, cadenceDays = 14 }) {
  const records = [];
  const sprints = new Map();
  const stats = { issuesSeen: issues.length, openSkipped: 0 };
  for (const issue of issues) {
    const status = mapStateType(issue.state?.type);
    const finishedAt = status === 'done' ? issue.completedAt : status === 'dropped' ? issue.canceledAt : null;
    if (!status || !finishedAt) {
      stats.openSkipped++;
      continue;
    }
    const period = periodFor(finishedAt, cadenceDays);
    sprints.set(period.name, period);
    records.push({
      ...baseRecord(issue, teamName, period.name),
      status,
      date_completed: status === 'done' ? toYmd(issue.completedAt) : null,
    });
  }
  return { records, sprints: [...sprints.values()], stats };
}

// ---------------------------------------------------------------------------
// Provider interface
// ---------------------------------------------------------------------------

const toRemoteTeam = (t) => ({ id: t.id, name: t.name, key: t.key, usesCycles: Boolean(t.cyclesEnabled) });

// Credentials are { apiKey }. A bare key string is also accepted (that's how
// integrations connected before multi-provider support were stored).
const apiKeyOf = (credentials) => (typeof credentials === 'string' ? credentials : credentials?.apiKey);

const MAX_KEY_LENGTH = 500;

// Request body -> credentials { apiKey }. Throws a 400 on bad input.
export function readCredentials(body) {
  const apiKey = typeof body?.apiKey === 'string' ? body.apiKey.trim() : '';
  if (!apiKey) throw new IntegrationError('INVALID_INPUT', 'apiKey is required.', 400);
  if (apiKey.length > MAX_KEY_LENGTH || /\s/.test(apiKey)) {
    throw new IntegrationError(
      'INVALID_INPUT',
      "That doesn't look like an API key. Paste the key exactly as your provider shows it.",
      400
    );
  }
  return { apiKey };
}

export const linearProvider = {
  id: 'linear',
  label: 'Linear',
  readCredentials,
  describeAccount: () => null,

  // -> { account: { name, email }, teams: [{ id, name, key, usesCycles }] }
  async validateCredentials(credentials, deps) {
    const data = await createLinearClient(apiKeyOf(credentials), deps)(VIEWER_AND_TEAMS);
    const teams = (data.teams?.nodes || []).map(toRemoteTeam).sort((a, b) => a.name.localeCompare(b.name));
    return { account: { name: data.viewer?.name ?? null, email: data.viewer?.email ?? null }, teams };
  },

  // -> { id, name, key, usesCycles } for one remote team, or throws UNKNOWN_REMOTE_TEAM.
  async getRemoteTeam(credentials, externalTeamId, deps) {
    const { teams } = await this.validateCredentials(credentials, deps);
    const team = teams.find((t) => t.id === externalTeamId);
    if (!team) {
      throw new IntegrationError(
        ERROR_CODES.UNKNOWN_REMOTE_TEAM,
        "That Linear team isn't visible to this API key any more. Pick another team or reconnect with a different key.",
        400
      );
    }
    return team;
  },

  // -> { sprintType, remoteTeam, records, sprints, stats }
  async fetchSyncData({ credentials, apiKey, externalTeamId, teamName, cadenceDays, lookbackDays, now = new Date() }, deps) {
    const query = createLinearClient(apiKeyOf(credentials ?? apiKey), deps);
    const { team } = await query(TEAM, { id: externalTeamId });
    const remoteTeam = toRemoteTeam(team);
    const since = new Date(now.getTime() - lookbackDays * DAY_MS).toISOString();

    if (!remoteTeam.usesCycles) {
      const issues = await paginate(query, FINISHED_ISSUES, { teamId: externalTeamId, since }, (d) => d.team.issues);
      return { sprintType: 'kanban', remoteTeam, ...buildPeriodRecords({ teamName, issues, cadenceDays }) };
    }

    const cycles = await paginate(query, CYCLES, { teamId: externalTeamId, since }, (d) => d.team.cycles);
    const issues = await paginate(query, CYCLE_ISSUES, { teamId: externalTeamId, since }, (d) => d.team.issues);
    const uncompletedByCycle = new Map();
    for (const cycle of cycles.filter((c) => cycleClosed(c, now))) {
      uncompletedByCycle.set(
        cycle.id,
        await paginate(query, UNCOMPLETED_AT_CLOSE, { cycleId: cycle.id }, (d) => d.cycle.uncompletedIssuesUponClose)
      );
    }
    return {
      sprintType: 'scrum',
      remoteTeam,
      ...buildCycleRecords({ teamName, cycles, issues, uncompletedByCycle, now }),
    };
  },
};
