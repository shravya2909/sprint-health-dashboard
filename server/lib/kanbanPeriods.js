// Rebuilds a kanban team's reporting periods from its tickets' completion
// dates. Used when a team switches to kanban, when a kanban team's period
// length changes, and by the backfill script (server/scripts/backfill-kanban-periods.js).
//
// Kanban teams have no user-defined sprints: every ticket belongs to the
// synthetic period (a `sprints` row named 'YYYY-MM-DD – YYYY-MM-DD') that
// contains its date_completed. Stats, drill-downs and trends then work on
// periods exactly as they do on sprints.

import { prisma } from '../db.js';
import { periodFor } from './periods.js';
import { toYmd } from './dates.js';

const toDbDate = (ymd) => new Date(`${ymd}T00:00:00Z`);
const time = (d) => (d ? new Date(d).getTime() : -Infinity);

// Pure planning step, so it can be unit-tested without a database.
//
// tickets: [{ id, sprintId, ticketId, dateCompleted, status, updatedAt }]
// Returns {
//   periods: [{ name, startDate, endDate }] — every period that should hold tickets,
//   targetPeriodById: Map of ticket id -> period name, for dated tickets,
//   deleteIds: ticket ids to remove,
//   undatedCount: tickets left where they are (no completion date),
// }
//
// A ticket id (e.g. "PHO-12") may appear in several old sprints, say carried
// over twice then done. In kanban it counts once, in the period it finished:
// the copy with the latest completion date is kept (ties: done first, then the
// most recently updated), and the other copies are removed. Undated copies of
// a ticket that also has a dated copy are stale history and removed too.
export function planPeriodRebuild(tickets, cadenceDays) {
  const byTicketId = new Map();
  for (const t of tickets) byTicketId.set(t.ticketId, [...(byTicketId.get(t.ticketId) || []), t]);

  const periods = new Map();
  const targetPeriodById = new Map();
  const deleteIds = [];
  let undatedCount = 0;

  for (const copies of byTicketId.values()) {
    const dated = copies.filter((t) => t.dateCompleted);
    if (dated.length === 0) {
      undatedCount += copies.length;
      continue;
    }
    const keep = [...dated].sort(
      (a, b) =>
        time(b.dateCompleted) - time(a.dateCompleted) ||
        (b.status === 'done') - (a.status === 'done') ||
        time(b.updatedAt) - time(a.updatedAt)
    )[0];
    const period = periodFor(`${toYmd(keep.dateCompleted)}T00:00:00Z`, cadenceDays);
    periods.set(period.name, period);
    targetPeriodById.set(keep.id, period.name);
    for (const t of copies) if (t !== keep) deleteIds.push(t.id);
  }

  return { periods: [...periods.values()], targetPeriodById, deleteIds, undatedCount };
}

// Rebuilds one team's periods in a single transaction. No-op (returns null)
// unless the team is kanban. Sprints left with no tickets are removed, along
// with anything stored on them (goals, cached AI summaries). Returns
// { periodCount, movedCount, removedDuplicateCount, undatedCount, removedSprintCount }.
export async function rebuildKanbanPeriods(teamId) {
  return prisma.$transaction(
    async (tx) => {
      const team = await tx.team.findUnique({
        where: { id: teamId },
        select: { sprintType: true, sprintCadenceDays: true },
      });
      if (!team || team.sprintType !== 'kanban') return null;

      const tickets = await tx.ticket.findMany({
        where: { sprint: { teamId } },
        select: { id: true, sprintId: true, ticketId: true, dateCompleted: true, status: true, updatedAt: true },
      });
      const plan = planPeriodRebuild(tickets, team.sprintCadenceDays);

      if (plan.deleteIds.length > 0) {
        await tx.ticket.deleteMany({ where: { id: { in: plan.deleteIds } } });
      }

      await tx.sprint.createMany({
        data: plan.periods.map((p) => ({
          teamId,
          name: p.name,
          startDate: toDbDate(p.startDate),
          endDate: toDbDate(p.endDate),
        })),
        skipDuplicates: true,
      });
      const periodRows = await tx.sprint.findMany({
        where: { teamId, name: { in: plan.periods.map((p) => p.name) } },
        select: { id: true, name: true },
      });
      const periodIdByName = new Map(periodRows.map((s) => [s.name, s.id]));

      // One UPDATE per destination period, only for tickets not already there.
      const movesByPeriod = new Map();
      for (const t of tickets) {
        const name = plan.targetPeriodById.get(t.id);
        if (!name) continue;
        const periodId = periodIdByName.get(name);
        if (t.sprintId === periodId) continue;
        movesByPeriod.set(periodId, [...(movesByPeriod.get(periodId) || []), t.id]);
      }
      let movedCount = 0;
      for (const [sprintId, ids] of movesByPeriod) {
        const { count } = await tx.ticket.updateMany({ where: { id: { in: ids } }, data: { sprintId } });
        movedCount += count;
      }

      // Periods that gained tickets have new numbers; drop their cached summaries.
      if (movesByPeriod.size > 0) {
        await tx.sprint.updateMany({
          where: { id: { in: [...movesByPeriod.keys()] }, aiSummary: { not: null } },
          data: { aiSummary: null, aiSummaryGeneratedAt: null },
        });
      }

      const { count: removedSprintCount } = await tx.sprint.deleteMany({ where: { teamId, tickets: { none: {} } } });

      return {
        periodCount: plan.periods.length,
        movedCount,
        removedDuplicateCount: plan.deleteIds.length,
        undatedCount: plan.undatedCount,
        removedSprintCount,
      };
    },
    { timeout: 120_000 }
  );
}

// Backfill: rebuilds periods for every kanban team that isn't synced from an
// issue tracker (synced teams get their periods from each sync). Scrum teams
// are untouched. Safe to run repeatedly: periods are deterministic, so a
// second run moves nothing.
export async function backfillKanbanPeriods() {
  const teams = await prisma.team.findMany({
    where: {
      sprintType: 'kanban',
      OR: [{ integration: null }, { integration: { status: { not: 'connected' } } }],
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  const results = [];
  for (const team of teams) {
    results.push({ team: team.name, ...(await rebuildKanbanPeriods(team.id)) });
  }
  return results;
}
