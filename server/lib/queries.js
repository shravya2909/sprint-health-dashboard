import { prisma } from '../db.js';
import { toYmd } from './dates.js';
import { computeSprintStats, computeSingleSprintStats, computeTeamSummary } from './stats.js';
import { computePeopleStats, recentSprints } from './people.js';


const SPRINT_SELECT = {
  id: true,
  teamId: true,
  name: true,
  startDate: true,
  endDate: true,
  sprintGoal: true,
  goalMet: true,
};
const TEAM_SELECT = { id: true, name: true, sprintCadenceDays: true, sprintType: true };
const INTEGRATION_SELECT = { integration: { select: { provider: true, status: true } } };

// Every endpoint returns teams in this one shape. `syncProvider` is the
// provider id ('linear' | 'azure_devops') when a sync is connected, else null.
// Never the key.
function toTeam({ integration, _count, ...team }) {
  return {
    ...team,
    ...(_count ? { sprintCount: _count.sprints } : {}),
    syncProvider: integration?.status === 'connected' ? integration.provider : null,
  };
}

function serializeSprint(s) {
  return { ...s, startDate: toYmd(s.startDate), endDate: toYmd(s.endDate) };
}

// Per-sprint totals come from one GROUP BY (sprint, status, type) in Postgres
// instead of loading every ticket; the index on tickets(sprint_id, ...) serves it.
async function groupTicketBuckets(ticketWhere) {
  const groups = await prisma.ticket.groupBy({
    by: ['sprintId', 'status', 'type'],
    where: ticketWhere,
    _sum: { storyPoints: true },
    _count: { _all: true },
  });
  return groups.map((g) => ({
    sprintId: g.sprintId,
    status: g.status,
    type: g.type,
    points: g._sum.storyPoints ?? 0,
    count: g._count._all,
  }));
}

export async function listTeams(orgId) {
  const teams = await prisma.team.findMany({
    where: { orgId },
    select: { ...TEAM_SELECT, ...INTEGRATION_SELECT, _count: { select: { sprints: true } } },
    orderBy: { name: 'asc' },
  });
  return teams.map(toTeam);
}

export async function findTeam(orgId, teamId) {
  const team = await prisma.team.findFirst({
    where: { id: teamId, orgId },
    select: { ...TEAM_SELECT, ...INTEGRATION_SELECT },
  });
  return team ? toTeam(team) : null;
}

// Team names are unique within an org (P2002 on the unique index).
const isUniqueViolation = (err) => err?.code === 'P2002';

// data: { name, sprintType, sprintCadenceDays }. Returns the team (same shape
// as findTeam), or null if the org already has a team with that name.
export async function createTeam(orgId, data) {
  try {
    const team = await prisma.team.create({ data: { orgId, ...data }, select: TEAM_SELECT });
    return { ...team, syncProvider: null };
  } catch (err) {
    if (isUniqueViolation(err)) return null;
    throw err;
  }
}

// Returns false if a rename collides with another team's name.
export async function updateTeam(teamId, data) {
  try {
    await prisma.team.update({ where: { id: teamId }, data });
    return true;
  } catch (err) {
    if (isUniqueViolation(err)) return false;
    throw err;
  }
}

export async function getTeamSprintStats(teamId) {
  const [sprints, buckets] = await Promise.all([
    prisma.sprint.findMany({ where: { teamId }, select: SPRINT_SELECT }),
    groupTicketBuckets({ sprint: { teamId } }),
  ]);
  return computeSprintStats(sprints.map(serializeSprint), buckets);
}

export async function getOrgTeamSummaries(orgId) {
  const [teams, sprints, buckets] = await Promise.all([
    prisma.team.findMany({ where: { orgId }, select: TEAM_SELECT }),
    prisma.sprint.findMany({ where: { team: { orgId } }, select: SPRINT_SELECT }),
    groupTicketBuckets({ sprint: { team: { orgId } } }),
  ]);

  const sprintsByTeam = new Map(teams.map((t) => [t.id, []]));
  for (const s of sprints) sprintsByTeam.get(s.teamId)?.push(serializeSprint(s));

  return teams.map((team) => computeTeamSummary(team, computeSprintStats(sprintsByTeam.get(team.id), buckets)));
}

function serializeTicket(t) {
  return {
    id: t.id,
    ticket_id: t.ticketId,
    story_points: t.storyPoints,
    status: t.status,
    type: t.type,
    assignee: t.assignee,
    date_completed: toYmd(t.dateCompleted),
    source: t.source,
  };
}

// Per-person stats over the team's last `window` sprints. Pass `assignee` to
// load only that person's tickets. Unassigned tickets are never loaded.
export async function getTeamPeopleStats(teamId, { window, assignee } = {}) {
  const sprints = await prisma.sprint.findMany({ where: { teamId }, select: SPRINT_SELECT });
  const inWindow = recentSprints(sprints.map(serializeSprint), window);
  const tickets = await prisma.ticket.findMany({
    where: {
      sprintId: { in: inWindow.map((s) => s.id) },
      assignee: assignee ?? { not: null },
    },
  });
  return computePeopleStats(
    inWindow,
    tickets.map((t) => ({ sprintId: t.sprintId, ...serializeTicket(t) })),
    { window }
  );
}

// Sets sprintGoal / goalMet on a sprint in the org. Returns the updated sprint
// (same shape as the detail's `sprint`), or null if it doesn't exist.
export async function updateSprint(orgId, sprintId, data) {
  const { count } = await prisma.sprint.updateMany({ where: { id: sprintId, team: { orgId } }, data });
  if (count === 0) return null;
  const sprint = await prisma.sprint.findUnique({ where: { id: sprintId }, select: SPRINT_SELECT });
  return serializeSprint(sprint);
}

// Full sprint detail, scoped to the org. Returns null if not found.
export async function getSprintDetail(orgId, sprintId) {
  const sprint = await prisma.sprint.findFirst({
    where: { id: sprintId, team: { orgId } },
    include: {
      team: { select: { ...TEAM_SELECT, ...INTEGRATION_SELECT } },
      tickets: { orderBy: { ticketId: 'asc' } },
    },
  });
  if (!sprint) return null;

  const tickets = sprint.tickets.map(serializeTicket);
  const sprintInfo = serializeSprint({
    id: sprint.id,
    teamId: sprint.teamId,
    name: sprint.name,
    startDate: sprint.startDate,
    endDate: sprint.endDate,
    sprintGoal: sprint.sprintGoal,
    goalMet: sprint.goalMet,
  });

  return {
    sprint: sprintInfo,
    team: toTeam(sprint.team),
    stats: computeSingleSprintStats(sprintInfo, tickets),
    tickets,
    aiSummary: sprint.aiSummary
      ? { summary: sprint.aiSummary, generatedAt: sprint.aiSummaryGeneratedAt.toISOString() }
      : null,
  };
}
