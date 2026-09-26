import { Router } from 'express';
import { prisma } from '../db.js';
import { getOrgId } from '../lib/org.js';
import { validateImportPayload } from '../lib/records.js';
import { importSprintData } from '../lib/importer.js';
import { evaluateAlertsSafely } from '../lib/alerts.js';
import { computeKeyStats, computeOrgRollup } from '../lib/stats.js';
import { validateSprintPatch } from '../lib/sprintGoals.js';
import { validateTeamPatch, validateNewTeam, needsPeriodRebuild, syncConflict } from '../lib/teamSettings.js';
import { rebuildKanbanPeriods } from '../lib/kanbanPeriods.js';
import { detectTrends, parseTrendWindow, MIN_TREND_WINDOW, MAX_TREND_WINDOW } from '../lib/trends.js';
import { parsePeopleWindow, normalizeAssignee, toPersonSummary, toPersonDetail, MIN_PEOPLE_WINDOW, MAX_PEOPLE_WINDOW } from '../lib/people.js';
import { computeOrgBenchmarks } from '../lib/benchmarks.js';
import {
  listTeams,
  findTeam,
  getTeamSprintStats,
  getTeamPeopleStats,
  getOrgTeamSummaries,
  getSprintDetail,
  updateSprint,
  createTeam,
  updateTeam,
} from '../lib/queries.js';
import { isUuid } from './validate.js';

const router = Router();

// POST /api/import  { rows, columnMap, statusMap, typeMap }
// Upserts teams -> sprints -> tickets; re-importing the same file is a no-op.
router.post('/import', async (req, res) => {
  const payload = validateImportPayload(req.body);
  const orgId = await getOrgId();
  const result = await importSprintData(orgId, payload);
  // New data may start or end trends. `alerts` is null if evaluation failed;
  // the import itself has already succeeded either way.
  res.json({ ...result, alerts: await evaluateAlertsSafely(orgId) });
});

// GET /api/teams
router.get('/teams', async (req, res) => {
  res.json({ teams: await listTeams(await getOrgId()) });
});

// GET /api/teams/:teamId/sprints — chronological sprint stats + headline numbers.
router.get('/teams/:teamId/sprints', async (req, res) => {
  const { teamId } = req.params;
  const team = isUuid(teamId) ? await findTeam(await getOrgId(), teamId) : null;
  if (!team) return res.status(404).json({ error: 'Team not found.' });

  const sprints = await getTeamSprintStats(team.id);
  res.json({ team, sprints, keyStats: computeKeyStats(sprints) });
});

const nameTaken = (name) => ({ error: `A team named "${name}" already exists.` });

// POST /api/teams  { name, sprintType, sprintCadenceDays? } — returns { team } (201).
// sprintCadenceDays is required for scrum (sprint length) and optional for
// kanban (reporting period length, default 14).
router.post('/teams', async (req, res) => {
  const data = validateNewTeam(req.body);
  const orgId = await getOrgId();
  const team = await createTeam(orgId, data);
  if (!team) return res.status(409).json(nameTaken(data.name));
  res.status(201).json({ team });
});

// PATCH /api/teams/:teamId  { name?, sprintType?, sprintCadenceDays? } — returns
// { team, periods, alerts }. Switching to kanban or changing a kanban team's
// period length rebuilds its reporting periods from ticket completion dates;
// `periods` reports what that did (null when nothing was rebuilt).
// Teams syncing from an issue tracker can't change settings the sync owns (409).
router.patch('/teams/:teamId', async (req, res) => {
  const data = validateTeamPatch(req.body);
  const { teamId } = req.params;
  const orgId = await getOrgId();
  const team = isUuid(teamId) ? await findTeam(orgId, teamId) : null;
  if (!team) return res.status(404).json({ error: 'Team not found.' });
  const conflict = syncConflict(team, data);
  if (conflict) return res.status(409).json({ error: conflict });
  if (!(await updateTeam(team.id, data))) return res.status(409).json(nameTaken(data.name));
  // Synced teams get their periods from the sync, never from a rebuild.
  const periods = !team.syncProvider && needsPeriodRebuild(team, data) ? await rebuildKanbanPeriods(team.id) : null;
  // Rebuilt periods are a new history for the trend detectors.
  const alerts = periods ? await evaluateAlertsSafely(orgId) : null;
  res.json({ team: await findTeam(orgId, team.id), periods, alerts });
});

// GET /api/teams/:teamId/trends?window=6 — trend flags over the last N sprints.
router.get('/teams/:teamId/trends', async (req, res) => {
  const window = parseTrendWindow(req.query.window);
  if (window === null) {
    return res
      .status(400)
      .json({ error: `window must be a whole number from ${MIN_TREND_WINDOW} to ${MAX_TREND_WINDOW}.` });
  }
  const { teamId } = req.params;
  const team = isUuid(teamId) ? await findTeam(await getOrgId(), teamId) : null;
  if (!team) return res.status(404).json({ error: 'Team not found.' });

  const sprints = await getTeamSprintStats(team.id);
  res.json(detectTrends(sprints, { window, sprintType: team.sprintType }));
});

// Resolves :teamId and ?sprints= for the people endpoints, or sends the error.
async function resolvePeopleRequest(req, res) {
  const window = parsePeopleWindow(req.query.sprints);
  if (window === null) {
    res.status(400).json({ error: `sprints must be a whole number from ${MIN_PEOPLE_WINDOW} to ${MAX_PEOPLE_WINDOW}.` });
    return null;
  }
  const { teamId } = req.params;
  const team = isUuid(teamId) ? await findTeam(await getOrgId(), teamId) : null;
  if (!team) {
    res.status(404).json({ error: 'Team not found.' });
    return null;
  }
  return { team, window };
}

// GET /api/teams/:teamId/people?sprints=6 — everyone with assigned tickets in
// the team's last N sprints, sorted by name. Unassigned tickets are excluded.
router.get('/teams/:teamId/people', async (req, res) => {
  const ctx = await resolvePeopleRequest(req, res);
  if (!ctx) return;
  const { window, sprints, people } = await getTeamPeopleStats(ctx.team.id, { window: ctx.window });
  res.json({ team: ctx.team, window, sprints, people: people.map(toPersonSummary) });
});

// GET /api/teams/:teamId/people/:assignee?sprints=6 — one person's history,
// stats and tickets over the team's last N sprints.
router.get('/teams/:teamId/people/:assignee', async (req, res) => {
  const ctx = await resolvePeopleRequest(req, res);
  if (!ctx) return;
  const name = normalizeAssignee(req.params.assignee);
  const { window, sprints, people } = name
    ? await getTeamPeopleStats(ctx.team.id, { window: ctx.window, assignee: name })
    : { people: [] };
  const person = people.find((p) => p.name === name);
  if (!person) {
    const unit = ctx.team.sprintType === 'kanban' ? 'periods' : 'sprints';
    return res.status(404).json({
      error: `No tickets assigned to "${name ?? ''}" in this team's last ${ctx.window} ${unit}.`,
      code: 'NO_TICKETS_IN_WINDOW',
    });
  }
  res.json({ team: ctx.team, window, sprints, person: toPersonDetail(person) });
});

// GET /api/sprints/:sprintId — sprint detail with stats and full ticket list.
router.get('/sprints/:sprintId', async (req, res) => {
  const { sprintId } = req.params;
  const detail = isUuid(sprintId) ? await getSprintDetail(await getOrgId(), sprintId) : null;
  if (!detail) return res.status(404).json({ error: 'Sprint not found.' });
  res.json(detail);
});

// PATCH /api/sprints/:sprintId  { sprintGoal?, goalMet? } — returns { sprint, alerts }.
// A goal assessment can start or end the goal-miss trend, so alerts are
// re-evaluated when goalMet is sent (`alerts` is null otherwise, or if
// evaluation failed; the update itself has succeeded either way).
router.patch('/sprints/:sprintId', async (req, res) => {
  const { sprintId } = req.params;
  const data = validateSprintPatch(req.body);
  const orgId = await getOrgId();
  const sprint = isUuid(sprintId) ? await updateSprint(orgId, sprintId, data) : null;
  if (!sprint) return res.status(404).json({ error: 'Sprint not found.' });
  const alerts = 'goalMet' in data ? await evaluateAlertsSafely(orgId) : null;
  res.json({ sprint, alerts });
});

// GET /api/org/rollup — { totalTeams, totalActiveSprints, avgCompletionRate, teamSummaries }
router.get('/org/rollup', async (req, res) => {
  const summaries = await getOrgTeamSummaries(await getOrgId());
  res.json(computeOrgRollup(summaries));
});

// GET /api/org/benchmarks — each team's latest completion and carryover rates
// and velocity variation, with its percentile among all teams and the org
// medians. Teams are in name order.
router.get('/org/benchmarks', async (req, res) => {
  const summaries = await getOrgTeamSummaries(await getOrgId());
  res.json(computeOrgBenchmarks(summaries));
});

// DELETE /api/data — wipes every team (and, by cascade, sprints and tickets)
// in the org. Backs the "Clear all data" button.
router.delete('/data', async (req, res) => {
  const { count } = await prisma.team.deleteMany({ where: { orgId: await getOrgId() } });
  res.json({ deletedTeams: count });
});

export default router;
