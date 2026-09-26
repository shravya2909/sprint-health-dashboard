// Client for the Sprint Health backend. The server owns every calculation;
// this module only moves JSON and tells mounted views when their data changed.
//
// Every call goes through request(), so network failures, non-JSON proxy
// errors and server error codes are handled the same way everywhere.

const BACKEND_DOWN_MESSAGE = "Couldn't reach the Sprint Health API. Is the backend running? (npm run server)";

// ---------------------------------------------------------------------------
// Change events
// ---------------------------------------------------------------------------
//
// 'data'   — sprint data changed (import, sync, clear, team or sprint edit).
//            Alerts are re-evaluated server-side on these, so it implies 'alerts'.
// 'alerts' — an alert was acknowledged.
const EVENT_NAME = { data: 'sprinthealth:data', alerts: 'sprinthealth:alerts' };

function emit(kind) {
  window.dispatchEvent(new Event(EVENT_NAME[kind]));
}

// Subscribes to one or more event kinds. Listening for 'alerts' also hears
// 'data'. Returns an unsubscribe function.
export function subscribe(kinds, callback) {
  const names = new Set();
  for (const kind of [].concat(kinds)) {
    names.add(EVENT_NAME[kind]);
    if (kind === 'alerts') names.add(EVENT_NAME.data);
  }
  for (const name of names) window.addEventListener(name, callback);
  return () => {
    for (const name of names) window.removeEventListener(name, callback);
  };
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  // code: machine-readable error code from the server, when it sends one
  // (e.g. 'INVALID_API_KEY' from the integration endpoints).
  constructor(message, status, code = null) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request(method, path, { body, signal } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(BACKEND_DOWN_MESSAGE, 0);
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // Non-JSON body: usually the Vite proxy reporting the backend is down.
  }

  if (!res.ok) {
    const message = data?.error || (res.status >= 500 ? BACKEND_DOWN_MESSAGE : `Request failed (HTTP ${res.status}).`);
    throw new ApiError(message, res.status, data?.code ?? null);
  }
  return data;
}

// Runs a mutation, then tells mounted views what changed.
async function mutate(kind, method, path, body) {
  const result = await request(method, path, { body });
  emit(kind);
  return result;
}

const enc = encodeURIComponent;
const teamUrl = (teamId) => `/teams/${enc(teamId)}`;
const withQuery = (path, params) => {
  const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString();
  return qs ? `${path}?${qs}` : path;
};

// ---------------------------------------------------------------------------
// Org
// ---------------------------------------------------------------------------

// { totalTeams, totalActiveSprints, teamsReporting, avgCompletionRate | null,
//   teamSummaries: [{ teamId, team, sprintType, sprintCadenceDays, sprintStats,
//                     latest, previous, current, trend }] }
export const fetchOrgRollup = (opts) => request('GET', '/org/rollup', opts);

// { window, teamCount, medians, teams: [{ teamId, team, completionPct,
//   carryoverPct, velocityVariationPct, velocityTrend, latestSprint }] }
export const fetchOrgBenchmarks = (opts) => request('GET', '/org/benchmarks', opts);

// { count, alerts } — active alerts, critical first then newest.
export const fetchOrgAlerts = (opts) => request('GET', '/org/alerts', opts);

export const clearAllData = () => mutate('data', 'DELETE', '/data');

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

// [{ id, name, sprintType, sprintCadenceDays, sprintCount, syncProvider }]
export const fetchTeams = (opts) => request('GET', '/teams', opts).then((d) => d.teams);

// { team, sprints: [sprint stats row], keyStats }
export const fetchTeamSprints = (teamId, opts) => request('GET', `${teamUrl(teamId)}/sprints`, opts);

// { window, sprintsAnalyzed, flags: [{ kind, severity, title, detail, streak, sprints }] }
export const fetchTeamTrends = (teamId, opts) => request('GET', `${teamUrl(teamId)}/trends`, opts);

// body: { name, sprintType, sprintCadenceDays? } -> team
export const createTeam = (body) => mutate('data', 'POST', '/teams', body).then((d) => d.team);

// patch: { name?, sprintType?, sprintCadenceDays? } -> { team, periods }.
// `periods` describes the rebuild when the change regrouped a kanban team.
export const updateTeam = (teamId, patch) =>
  mutate('data', 'PATCH', teamUrl(teamId), patch).then(({ team, periods }) => ({ team, periods }));

// { team, window, sprints, people } — people sorted by name.
export const fetchTeamPeople = (teamId, { sprints, ...opts } = {}) =>
  request('GET', withQuery(`${teamUrl(teamId)}/people`, { sprints }), opts);

// { team, window, sprints, person } with person.tickets and person.carryoverTickets.
export const fetchPerson = (teamId, assignee, { sprints, ...opts } = {}) =>
  request('GET', withQuery(`${teamUrl(teamId)}/people/${enc(assignee)}`, { sprints }), opts);

// ---------------------------------------------------------------------------
// Sprints
// ---------------------------------------------------------------------------

// { sprint, team, stats, tickets, aiSummary: { summary, generatedAt } | null }
export const fetchSprint = (sprintId, opts) => request('GET', `/sprints/${enc(sprintId)}`, opts);

// patch: { sprintGoal?, goalMet? } -> sprint. A goal assessment can raise or
// resolve a goal-miss alert, so this is a data change.
export const updateSprint = (sprintId, patch) =>
  mutate('data', 'PATCH', `/sprints/${enc(sprintId)}`, patch).then((d) => d.sprint);

// -> { summary, generatedAt }; also cached on the sprint server-side. Not a
// data change: nothing else displays the summary.
export const generateSprintSummary = (sprintId) => request('POST', '/sprint-summary', { body: { sprintId } });

// ---------------------------------------------------------------------------
// CSV import
// ---------------------------------------------------------------------------

// rows: parsed CSV rows (mapped columns only); the server applies the mappings
// and merges. newTeams: { [name]: { sprintType, sprintCadenceDays } } for teams
// in the file that don't exist yet.
export const importSprintData = ({ rows, columnMap, statusMap, typeMap, newTeams = {} }) =>
  mutate('data', 'POST', '/import', { rows, columnMap, statusMap, typeMap, newTeams });

const SAMPLE_ROW_COUNT = 5;

// AI is the primary decision-maker for column mapping: given the headers, a
// few sample rows and the heuristic's own best guess, Claude confirms,
// corrects or improves each field and explains why.
// -> { fields: { field: { column: header | null, confidence: 'high'|'medium'|'low', reason } } }
export async function inferColumnMapping(headers, rows, heuristicMapping, opts) {
  const data = await request('POST', '/infer-mapping', {
    ...opts,
    body: { headers, sampleRows: rows.slice(0, SAMPLE_ROW_COUNT), heuristicMapping },
  });
  return { fields: data?.fields || {} };
}

// Same AI-confirm step for the status/type value normalization screen.
// -> { status: { raw: { value, confidence, reason } }, type: { raw: {...} } }
export const inferValueMapping = ({ statusValues, statusGuesses, typeValues, typeGuesses }, opts) =>
  request('POST', '/infer-value-mapping', {
    ...opts,
    body: {
      status: { values: statusValues, guesses: statusGuesses },
      type: { values: typeValues, guesses: typeGuesses },
    },
  });

// ---------------------------------------------------------------------------
// Integrations (one per team). The API never returns stored credentials.
// ---------------------------------------------------------------------------

const integrationUrl = (teamId) => `${teamUrl(teamId)}/integrations`;

export const fetchIntegration = (teamId, opts) => request('GET', integrationUrl(teamId), opts).then((d) => d.integration);

// Validates credentials -> { integration, account, remoteTeams }.
// body: { provider: 'linear', apiKey } | { provider: 'azure_devops', organization, pat }
export const connectIntegration = (teamId, { provider = 'linear', ...credentials }) =>
  request('POST', integrationUrl(teamId), { body: { provider, ...credentials } });

// Confirms the remote team -> { integration, remoteTeam }. Connecting changes
// which team settings are editable, so views refresh.
export const chooseIntegrationTeam = (teamId, externalTeamId) =>
  mutate('data', 'PATCH', integrationUrl(teamId), { externalTeamId });

export const disconnectIntegration = (teamId) => mutate('data', 'DELETE', integrationUrl(teamId));

// Runs a sync now -> { integration, result, alerts }.
export const syncIntegration = (teamId) => mutate('data', 'POST', `${integrationUrl(teamId)}/sync`);

// ---------------------------------------------------------------------------
// Alerts
// ---------------------------------------------------------------------------

// filters: { teamId?, severity?, status?: 'active' | 'acknowledged' | 'resolved' | 'all' }
export const fetchAlerts = (filters = {}, opts) =>
  request('GET', withQuery('/alerts', filters), opts).then((d) => d.alerts);

// Doesn't emit on its own: the caller plays a short exit animation, removes the
// row locally, then calls notifyAlertsChanged() so other views (the bell,
// other panels) catch up without yanking the row out mid-animation.
export const acknowledgeAlert = (alertId) =>
  request('PATCH', `/alerts/${enc(alertId)}/acknowledge`, { body: {} }).then((d) => d.alert);

export const notifyAlertsChanged = () => emit('alerts');

// ---------------------------------------------------------------------------
// Slack (one org-wide webhook). The URL itself is never returned.
// ---------------------------------------------------------------------------

// { connected: false } | { connected: true, webhookHint, connectedAt, lastDeliveredAt, lastDeliveryError }
export const fetchSlackIntegration = (opts) => request('GET', '/slack-integration', opts);

// Sends a test message; saves the webhook only if Slack accepts it.
export const connectSlack = (webhookUrl) => request('POST', '/slack-integration', { body: { webhookUrl } });
export const sendSlackTest = () => request('POST', '/slack-integration/test');
export const disconnectSlack = () => request('DELETE', '/slack-integration');
