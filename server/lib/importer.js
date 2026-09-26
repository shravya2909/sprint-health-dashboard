import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import { buildRecords, latestKanbanCopies, missingColumnsFor, teamNamesInRows, ValidationError } from './records.js';
import { validateNewTeamSettings } from './teamSettings.js';

const TICKET_CHUNK_SIZE = 1000;
const PREVIEW_ROW_COUNT = 20;

// Bulk upsert of one chunk of tickets in a single statement. Merge key is
// (sprint_id, external ticket_id), matching the old localStorage behaviour of
// keying on team+sprint+ticket_id (sprint_id already encodes the team).
//
// The WHERE on DO UPDATE skips rows whose values haven't changed, so RETURNING
// yields only inserted + actually-changed rows. That lets us report accurate
// counts and invalidate cached AI summaries only for sprints whose data moved.
async function upsertTicketChunk(tx, tickets) {
  const col = (key) => tickets.map((t) => t[key]);
  return tx.$queryRaw`
    INSERT INTO tickets (id, sprint_id, ticket_id, story_points, status, type, assignee, date_completed, source, updated_at)
    SELECT u.id, u.sprint_id, u.ticket_id, u.story_points, u.status, u.type, u.assignee, u.date_completed, u.source, now()
    FROM unnest(
      ${col('id')}::uuid[],
      ${col('sprintId')}::uuid[],
      ${col('ticket_id')}::text[],
      ${col('story_points')}::float8[],
      ${col('status')}::ticket_status[],
      ${col('type')}::ticket_type[],
      ${col('assignee')}::text[],
      ${col('date_completed')}::date[],
      ${col('source')}::ticket_source[]
    ) AS u(id, sprint_id, ticket_id, story_points, status, type, assignee, date_completed, source)
    ON CONFLICT (sprint_id, ticket_id) DO UPDATE SET
      story_points = EXCLUDED.story_points,
      status = EXCLUDED.status,
      type = EXCLUDED.type,
      assignee = EXCLUDED.assignee,
      date_completed = EXCLUDED.date_completed,
      source = EXCLUDED.source,
      updated_at = now()
    WHERE (tickets.story_points, tickets.status, tickets.type, tickets.assignee, tickets.date_completed, tickets.source)
      IS DISTINCT FROM
      (EXCLUDED.story_points, EXCLUDED.status, EXCLUDED.type, EXCLUDED.assignee, EXCLUDED.date_completed, EXCLUDED.source)
    RETURNING sprint_id::text AS "sprintId", (xmax = 0) AS inserted
  `;
}

// In kanban a ticket sits in exactly one period: the one it finished in. When
// a re-import or sync moves a ticket to a new period (e.g. it was reopened and
// finished later), remove its copy from the old period. Returns the ids of the
// sprints (periods) that lost tickets.
async function removeMovedKanbanTickets(tx, tickets) {
  if (tickets.length === 0) return [];
  const col = (key) => tickets.map((t) => t[key]);
  const rows = await tx.$queryRaw`
    DELETE FROM tickets t
    USING sprints s, unnest(${col('teamId')}::uuid[], ${col('sprintId')}::uuid[], ${col('ticket_id')}::text[])
      AS u(team_id, sprint_id, ticket_id)
    WHERE t.sprint_id = s.id
      AND s.team_id = u.team_id
      AND t.ticket_id = u.ticket_id
      AND t.sprint_id <> u.sprint_id
    RETURNING t.sprint_id::text AS "sprintId"
  `;
  return [...new Set(rows.map((r) => r.sprintId))];
}

const sprintKey = (team, sprint) => `${team}\u0000${sprint}`;
const toDbDate = (ymd) => (ymd ? new Date(`${ymd}T00:00:00Z`) : undefined);

// Shared merge used by CSV import and integration syncs, so both follow the
// same rules: teams and sprints are matched by name (and created on first
// sight), tickets by sprint + external ticket_id.
//
// records: normalized [{ team, sprint, ticket_id, story_points, status, type,
//          assignee, date_completed }]
// options.source: 'csv' | 'linear' — stored on every ticket written.
// options.sprintDates: Map of sprintKey(team, sprint) -> { startDate, endDate }
//          ('YYYY-MM-DD'). Applied on create and update, since synced cycle
//          dates are authoritative. CSV imports only carry them for kanban
//          reporting periods.
// options.newTeams: Map of team name -> { sprintType, sprintCadenceDays } used
//          when that team is created here. Teams not in it (and every team
//          created by a sync) get the schema defaults (14-day cadence, scrum).
export async function mergeRecords(orgId, records, { source = 'csv', sprintDates = new Map(), newTeams = new Map() } = {}) {
  // Same key twice in one INSERT ... ON CONFLICT is an error; last one wins.
  const byKey = new Map();
  for (const r of records) byKey.set(`${sprintKey(r.team, r.sprint)}\u0000${r.ticket_id}`, r);
  const unique = [...byKey.values()];

  const teamNames = [...new Set(unique.map((r) => r.team))];
  const sprintKeys = new Map(); // sprintKey -> { team, sprint }
  for (const r of unique) sprintKeys.set(sprintKey(r.team, r.sprint), { team: r.team, sprint: r.sprint });
  // Sprints with dates but no tickets yet (e.g. a cycle where nothing finished) still get created.
  for (const key of sprintDates.keys()) {
    if (!sprintKeys.has(key)) {
      const [team, sprint] = key.split('\u0000');
      sprintKeys.set(key, { team, sprint });
      if (!teamNames.includes(team)) teamNames.push(team);
    }
  }

  let inserted = 0;
  let updated = 0;
  let writtenCount = 0;
  const teamIdByName = new Map();

  if (sprintKeys.size > 0) {
    await prisma.$transaction(
      async (tx) => {
        // Teams and sprints: one batched insert (existing rows are skipped by
        // their unique keys) plus one lookup each, instead of an upsert per
        // row. New teams get their chosen settings, else the schema defaults.
        await tx.team.createMany({
          data: teamNames.map((name) => ({ orgId, name, ...newTeams.get(name) })),
          skipDuplicates: true,
        });
        const teamRows = await tx.team.findMany({
          where: { orgId, name: { in: teamNames } },
          select: { id: true, name: true, sprintType: true },
        });
        const kanbanTeamIds = new Set();
        for (const t of teamRows) {
          teamIdByName.set(t.name, t.id);
          if (t.sprintType === 'kanban') kanbanTeamIds.add(t.id);
        }

        const dateDataFor = (key) => {
          const dates = sprintDates.get(key);
          return dates ? { startDate: toDbDate(dates.startDate), endDate: toDbDate(dates.endDate) } : {};
        };
        await tx.sprint.createMany({
          data: [...sprintKeys].map(([key, { team, sprint }]) => ({
            teamId: teamIdByName.get(team),
            name: sprint,
            ...dateDataFor(key),
          })),
          skipDuplicates: true,
        });
        const namesByTeamId = new Map();
        for (const { team, sprint } of sprintKeys.values()) {
          const teamId = teamIdByName.get(team);
          namesByTeamId.set(teamId, [...(namesByTeamId.get(teamId) || []), sprint]);
        }
        const sprintRows = await tx.sprint.findMany({
          where: { OR: [...namesByTeamId].map(([teamId, names]) => ({ teamId, name: { in: names } })) },
          select: { id: true, teamId: true, name: true, startDate: true, endDate: true },
        });
        const teamNameById = new Map([...teamIdByName].map(([name, id]) => [id, name]));
        const sprintIdByKey = new Map();
        const sameDay = (a, b) => (a ? a.getTime() : null) === (b ? b.getTime() : null);
        for (const row of sprintRows) {
          const key = sprintKey(teamNameById.get(row.teamId), row.name);
          sprintIdByKey.set(key, row.id);
          // Synced sprints carry authoritative dates; update only ones that changed.
          const dates = dateDataFor(key);
          if (dates.startDate && (!sameDay(row.startDate, dates.startDate) || !sameDay(row.endDate, dates.endDate))) {
            await tx.sprint.update({ where: { id: row.id }, data: dates });
          }
        }

        const isKanban = (teamName) => kanbanTeamIds.has(teamIdByName.get(teamName));
        const tickets = latestKanbanCopies(unique, isKanban).map((r) => ({
          ...r,
          source,
          id: randomUUID(),
          teamId: teamIdByName.get(r.team),
          sprintId: sprintIdByKey.get(sprintKey(r.team, r.sprint)),
        }));
        writtenCount = tickets.length;

        const changedSprintIds = new Set();
        for (let i = 0; i < tickets.length; i += TICKET_CHUNK_SIZE) {
          const result = await upsertTicketChunk(tx, tickets.slice(i, i + TICKET_CHUNK_SIZE));
          for (const row of result) {
            if (row.inserted) inserted++;
            else updated++;
            changedSprintIds.add(row.sprintId);
          }
        }

        const kanbanTickets = tickets.filter((t) => kanbanTeamIds.has(t.teamId));
        // Kanban periods created above for a copy that latestKanbanCopies dropped.
        const keptSprintIds = new Set(tickets.map((t) => t.sprintId));
        const emptiedCandidates = [...sprintIdByKey.entries()]
          .filter(([key, id]) => !keptSprintIds.has(id) && kanbanTeamIds.has(teamIdByName.get(key.split('\u0000')[0])))
          .map(([, id]) => id);
        for (let i = 0; i < kanbanTickets.length; i += TICKET_CHUNK_SIZE) {
          const sprintIds = await removeMovedKanbanTickets(tx, kanbanTickets.slice(i, i + TICKET_CHUNK_SIZE));
          for (const id of sprintIds) {
            changedSprintIds.add(id);
            emptiedCandidates.push(id);
          }
        }
        // A period whose only tickets moved out no longer means anything.
        if (emptiedCandidates.length > 0) {
          await tx.sprint.deleteMany({ where: { id: { in: emptiedCandidates }, tickets: { none: {} } } });
        }

        // A cached AI summary describes the old numbers; drop it when they change.
        if (changedSprintIds.size > 0) {
          await tx.sprint.updateMany({
            where: { id: { in: [...changedSprintIds] }, aiSummary: { not: null } },
            data: { aiSummary: null, aiSummaryGeneratedAt: null },
          });
        }
      },
      { timeout: 120_000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted }
    );
  }

  return {
    records: unique,
    teamIdByName,
    importedCount: writtenCount,
    inserted,
    updated,
    unchanged: writtenCount - inserted - updated,
    teamCount: teamNames.length,
    sprintCount: sprintKeys.size,
  };
}

// Works out each team's way of working for a CSV import: existing teams keep
// theirs; teams being created need settings in payload.newTeams (sprintType,
// plus sprintCadenceDays for scrum). Returns { teamModes, newTeams } as Maps
// of team name -> { sprintType, sprintCadenceDays }.
async function resolveTeamModes(orgId, { rows, columnMap, newTeams: requested }) {
  const names = teamNamesInRows(rows, columnMap);
  const existing = await prisma.team.findMany({
    where: { orgId, name: { in: names } },
    select: { name: true, sprintType: true, sprintCadenceDays: true },
  });
  const teamModes = new Map(existing.map((t) => [t.name, { sprintType: t.sprintType, sprintCadenceDays: t.sprintCadenceDays }]));
  const newTeams = new Map();
  const unconfigured = [];
  for (const name of names) {
    if (teamModes.has(name)) continue;
    if (!requested[name]) {
      unconfigured.push(name);
      continue;
    }
    const settings = validateNewTeamSettings(requested[name], { label: `new team "${name}"` });
    newTeams.set(name, settings);
    teamModes.set(name, settings);
  }
  if (unconfigured.length > 0) {
    throw new ValidationError(
      `Choose scrum or kanban for each new team before importing. Missing for: ${unconfigured.join(', ')}. ` +
        'Send newTeams: { "<team name>": { sprintType, sprintCadenceDays } }.'
    );
  }

  const missing = missingColumnsFor(columnMap, [...teamModes.values()].map((m) => m.sprintType));
  if (missing.length > 0) {
    const why = { sprint: 'scrum teams are grouped by sprint', date_completed: 'kanban teams are grouped into periods by completion date' };
    throw new ValidationError(`columnMap is missing required fields: ${missing.join(', ')} (${missing.map((f) => why[f]).join('; ')}).`);
  }
  return { teamModes, newTeams };
}

// payload: validated { rows, columnMap, statusMap, typeMap, newTeams }
export async function importSprintData(orgId, payload) {
  const { teamModes, newTeams } = await resolveTeamModes(orgId, payload);
  const { records: built, skipped, skippedNoDate, duplicates, periodDates } = buildRecords(payload, teamModes);
  const { records, teamIdByName, ...counts } = await mergeRecords(orgId, built, {
    source: 'csv',
    sprintDates: periodDates,
    newTeams,
  });

  return {
    importedCount: counts.importedCount,
    inserted: counts.inserted,
    updated: counts.updated,
    unchanged: counts.unchanged,
    skippedRows: skipped,
    // Of skippedRows: kanban rows with no usable completion date.
    skippedNoDateRows: skippedNoDate,
    duplicateRows: duplicates,
    newTeams: [...newTeams].map(([name, settings]) => ({ name, ...settings })),
    teamCount: counts.teamCount,
    sprintCount: counts.sprintCount,
    previewRows: records.slice(0, PREVIEW_ROW_COUNT).map((r) => ({ ...r, teamId: teamIdByName.get(r.team) ?? null })),
  };
}
