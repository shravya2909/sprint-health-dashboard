// Provider registry. Each provider module implements the same interface, so
// adding one (e.g. Jira) means writing providers/jira.js, registering it here,
// and adding its id to the IntegrationProvider enum in prisma/schema.prisma.
//
// Provider interface:
//   id, label
//   readCredentials(body) -> credentials object (throws a 400 IntegrationError
//     on bad input). Linear: { apiKey }. Azure DevOps: { organization, pat }.
//     The service stores it encrypted as JSON.
//   describeAccount(credentials) -> non-secret account label for the UI, or null
//   validateCredentials(credentials, deps?)
//     -> { account: { name, email }, teams: [{ id, name, key, usesCycles }] }
//     Throws IntegrationError INVALID_API_KEY for a bad key.
//   getRemoteTeam(credentials, externalTeamId, deps?)
//     -> { id, name, key, usesCycles }; throws UNKNOWN_REMOTE_TEAM
//   fetchSyncData({ credentials, externalTeamId, teamName, cadenceDays, lookbackDays, now }, deps?)
//     -> { sprintType: 'scrum' | 'kanban', remoteTeam, records, sprints, stats }
//     records use the same normalized shape as CSV import (server/lib/records.js),
//     with `team` set to the dashboard team's name. sprints carry their dates.
//
// `deps` lets tests inject fetch / an API URL.

import { linearProvider } from './providers/linear.js';
import { azureDevopsProvider } from './providers/azureDevops.js';

export const PROVIDERS = {
  [linearProvider.id]: linearProvider,
  [azureDevopsProvider.id]: azureDevopsProvider,
};

export const PROVIDER_IDS = Object.keys(PROVIDERS);

export function getProvider(id) {
  return PROVIDERS[id] || null;
}
