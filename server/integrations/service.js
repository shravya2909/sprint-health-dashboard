// Provider-agnostic integration lifecycle: connect, choose remote team,
// disconnect, sync. Routes call these; providers only talk to their APIs.

import { prisma } from '../db.js';
import { mergeRecords } from '../lib/importer.js';
import { evaluateAlertsSafely } from '../lib/alerts.js';
import { getProvider } from './index.js';
import { encryptSecret, decryptSecret, assertEncryptionConfigured } from './crypto.js';
import { IntegrationError, ERROR_CODES } from './errors.js';

// How far back a sync looks. Cycles/periods older than this are left as-is.
export const SYNC_LOOKBACK_DAYS = Number(process.env.SYNC_LOOKBACK_DAYS) || 180;

// Everything the API may return about an integration. The encrypted key is
// deliberately absent: it must never leave the server.
const PUBLIC_SELECT = {
  provider: true,
  status: true,
  externalAccount: true,
  externalTeamId: true,
  externalTeamName: true,
  lastSyncedAt: true,
  lastSyncError: true,
  lastSyncStats: true,
  createdAt: true,
};

export function toPublicIntegration(row) {
  if (!row) return null;
  return {
    provider: row.provider,
    status: row.status,
    // Non-secret account label (Azure DevOps organization); null for Linear.
    externalAccount: row.externalAccount ?? null,
    externalTeamId: row.externalTeamId,
    externalTeamName: row.externalTeamName,
    lastSyncedAt: row.lastSyncedAt ? row.lastSyncedAt.toISOString() : null,
    lastSyncError: row.lastSyncError,
    lastSyncStats: row.lastSyncStats,
    connectedAt: row.createdAt.toISOString(),
  };
}

export async function getIntegration(teamId) {
  return toPublicIntegration(await prisma.integration.findUnique({ where: { teamId }, select: PUBLIC_SELECT }));
}

function requireProvider(providerId) {
  const provider = getProvider(providerId);
  if (!provider) {
    throw new IntegrationError('UNKNOWN_PROVIDER', `Unknown provider "${providerId}".`, 400);
  }
  return provider;
}

// Credentials are stored as encrypted JSON. Integrations connected before
// multi-provider support stored a bare Linear API key; those still decrypt.
function encryptCredentials(credentials) {
  return encryptSecret(JSON.stringify(credentials));
}

export function decryptCredentials(stored) {
  const plain = decryptSecret(stored);
  if (plain.startsWith('{')) {
    try {
      return JSON.parse(plain);
    } catch {
      // fall through: treat as a bare key
    }
  }
  return { apiKey: plain };
}

const NO_REMOTE_TEAMS_MESSAGE = {
  linear: "This API key works, but it can't see any Linear teams. Use a key from an account that's a member of the team you want to sync.",
  azure_devops: "This token works, but it can't see any projects in that organization. Check the organization name, or use a token from an account with access to the project.",
};

// Step 1: validate the credentials with the provider and store them
// (encrypted) as a pending integration. Returns the remote teams (Linear
// teams / Azure DevOps projects) to pick from. `body` carries the provider's
// own credential fields. A failed validation stores nothing and leaves any
// existing integration alone.
export async function connect(teamId, providerId, body, deps) {
  const provider = requireProvider(providerId);
  // Older callers passed a bare Linear API key.
  const credentials = provider.readCredentials(typeof body === 'string' ? { apiKey: body } : body);
  assertEncryptionConfigured();
  const { account, teams } = await provider.validateCredentials(credentials, deps);
  if (teams.length === 0) {
    throw new IntegrationError(
      ERROR_CODES.NO_TEAMS,
      NO_REMOTE_TEAMS_MESSAGE[providerId] || `These credentials can't see anything to sync in ${provider.label}.`,
      422
    );
  }
  const data = {
    provider: providerId,
    status: 'pending',
    apiKeyEncrypted: encryptCredentials(credentials),
    externalAccount: provider.describeAccount?.(credentials) ?? null,
    externalTeamId: null,
    externalTeamName: null,
    lastSyncError: null,
  };
  const row = await prisma.integration.upsert({
    where: { teamId },
    create: { teamId, ...data },
    update: data,
    select: PUBLIC_SELECT,
  });
  return { integration: toPublicIntegration(row), account, remoteTeams: teams };
}

async function loadSecretRow(teamId) {
  const row = await prisma.integration.findUnique({ where: { teamId } });
  if (!row) {
    throw new IntegrationError(ERROR_CODES.NOT_CONNECTED, 'This team has no integration. Connect one first.', 404);
  }
  return row;
}

// Step 2: confirm which remote team maps to this dashboard team.
export async function chooseRemoteTeam(teamId, externalTeamId, deps) {
  const row = await loadSecretRow(teamId);
  const provider = requireProvider(row.provider);
  const remoteTeam = await provider.getRemoteTeam(decryptCredentials(row.apiKeyEncrypted), externalTeamId, deps);
  const updated = await prisma.integration.update({
    where: { teamId },
    data: { status: 'connected', externalTeamId: remoteTeam.id, externalTeamName: remoteTeam.name },
    select: PUBLIC_SELECT,
  });
  return { integration: toPublicIntegration(updated), remoteTeam };
}

// Removes the connection (and the stored key). Synced tickets stay: they're
// the team's history, and the next CSV import or reconnect merges with them.
export async function disconnect(teamId) {
  const { count } = await prisma.integration.deleteMany({ where: { teamId } });
  return count > 0;
}

// One sync per team at a time (per server process).
const syncsInFlight = new Set();

// Pulls the remote team's data through the provider and merges it with the
// same rules as CSV import. Records the outcome (success or error) on the
// integration so the UI can show it.
export async function syncTeam(orgId, team, { now = new Date(), deps } = {}) {
  const row = await loadSecretRow(team.id);
  if (row.status !== 'connected' || !row.externalTeamId) {
    throw new IntegrationError(ERROR_CODES.NOT_CONNECTED, 'Finish connecting (pick a team) before syncing.', 409);
  }
  if (syncsInFlight.has(team.id)) {
    throw new IntegrationError(ERROR_CODES.SYNC_IN_PROGRESS, 'A sync for this team is already running.', 409);
  }

  syncsInFlight.add(team.id);
  try {
    const provider = requireProvider(row.provider);
    const data = await provider.fetchSyncData(
      {
        credentials: decryptCredentials(row.apiKeyEncrypted),
        externalTeamId: row.externalTeamId,
        teamName: team.name,
        cadenceDays: team.sprintCadenceDays,
        lookbackDays: SYNC_LOOKBACK_DAYS,
        now,
      },
      deps
    );

    // Sprint type follows the remote team: cycles/iterations -> scrum, none ->
    // kanban. Set it before merging: the merge only removes a kanban ticket's
    // stale copies (e.g. from an earlier CSV import as scrum) when it already
    // knows the team is kanban, so doing this afterwards double-counted work
    // until the next sync.
    if (team.sprintType !== data.sprintType) {
      await prisma.team.update({ where: { id: team.id }, data: { sprintType: data.sprintType } });
    }

    const sprintDates = new Map(data.sprints.map((s) => [`${team.name}\u0000${s.name}`, s]));
    const merged = await mergeRecords(orgId, data.records, { source: row.provider, sprintDates });

    const stats = {
      importedCount: merged.importedCount,
      inserted: merged.inserted,
      updated: merged.updated,
      unchanged: merged.unchanged,
      sprintCount: data.sprints.length,
      sprintType: data.sprintType,
      lookbackDays: SYNC_LOOKBACK_DAYS,
      ...data.stats,
    };
    await prisma.integration.update({
      where: { teamId: team.id },
      data: { lastSyncedAt: now, lastSyncError: null, lastSyncStats: stats, externalTeamName: data.remoteTeam.name },
    });
    const alerts = await evaluateAlertsSafely(orgId);
    return { integration: await getIntegration(team.id), result: stats, alerts };
  } catch (err) {
    const message = err instanceof IntegrationError ? err.message : `Sync failed: ${err.message}`;
    await prisma.integration
      .update({ where: { teamId: team.id }, data: { lastSyncError: message } })
      .catch(() => {}); // the integration may have been removed mid-sync
    throw err;
  } finally {
    syncsInFlight.delete(team.id);
  }
}
