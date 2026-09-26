import { Router } from 'express';
import { getOrgId } from '../lib/org.js';
import { findTeam } from '../lib/queries.js';
import { isUuid } from './validate.js';
import { PROVIDER_IDS } from '../integrations/index.js';
import { IntegrationError } from '../integrations/errors.js';
import { getIntegration, connect, chooseRemoteTeam, disconnect, syncTeam } from '../integrations/service.js';

const router = Router();

async function requireTeam(req, res) {
  const { teamId } = req.params;
  const team = isUuid(teamId) ? await findTeam(await getOrgId(), teamId) : null;
  if (!team) res.status(404).json({ error: 'Team not found.' });
  return team;
}

// The provider's own module validates its credential fields (connect() calls
// provider.readCredentials), so this only checks which provider is meant.
function readProvider(body) {
  const { provider = 'linear' } = body || {};
  if (!PROVIDER_IDS.includes(provider)) {
    throw new IntegrationError('INVALID_INPUT', `provider must be one of: ${PROVIDER_IDS.join(', ')}.`, 400);
  }
  return provider;
}

// GET /api/teams/:teamId/integrations
// -> { integration: null | { provider, status, externalTeamId, externalTeamName,
//      lastSyncedAt, lastSyncError, lastSyncStats, connectedAt } }. Never includes the key.
router.get('/teams/:teamId/integrations', async (req, res) => {
  const team = await requireTeam(req, res);
  if (!team) return;
  res.json({ integration: await getIntegration(team.id) });
});

// POST /api/teams/:teamId/integrations
//   Linear:       { provider?: 'linear', apiKey }
//   Azure DevOps: { provider: 'azure_devops', organization, pat }
// Validates the credentials against the provider, stores them encrypted as a
// pending integration, and returns the remote teams (Linear teams / Azure
// DevOps projects) to choose from.
// -> { integration, account, remoteTeams: [{ id, name, key, usesCycles, detail? }] }
router.post('/teams/:teamId/integrations', async (req, res) => {
  const provider = readProvider(req.body);
  const team = await requireTeam(req, res);
  if (!team) return;
  res.status(201).json(await connect(team.id, provider, req.body));
});

// PATCH /api/teams/:teamId/integrations  { externalTeamId }
// Confirms which remote team (Linear team / Azure DevOps project) maps to this
// dashboard team. The provider is the one chosen at connect time.
router.patch('/teams/:teamId/integrations', async (req, res) => {
  const { externalTeamId } = req.body || {};
  if (typeof externalTeamId !== 'string' || !externalTeamId.trim()) {
    throw new IntegrationError('INVALID_INPUT', 'externalTeamId is required.', 400);
  }
  const team = await requireTeam(req, res);
  if (!team) return;
  res.json(await chooseRemoteTeam(team.id, externalTeamId.trim()));
});

// DELETE /api/teams/:teamId/integrations — disconnects. Synced tickets are kept.
router.delete('/teams/:teamId/integrations', async (req, res) => {
  const team = await requireTeam(req, res);
  if (!team) return;
  const removed = await disconnect(team.id);
  if (!removed) return res.status(404).json({ error: 'This team has no integration.' });
  res.json({ disconnected: true });
});

// POST /api/teams/:teamId/integrations/sync — runs a sync now.
// -> { integration, result: { importedCount, inserted, updated, unchanged, sprintCount, sprintType, ... } }
router.post('/teams/:teamId/integrations/sync', async (req, res) => {
  const team = await requireTeam(req, res);
  if (!team) return;
  res.json(await syncTeam(await getOrgId(), team));
});

export default router;
