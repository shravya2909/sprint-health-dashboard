// Turns raw CSV rows + the user's column/value mappings into normalized ticket
// records. Moved server-side from src/lib/normalize.js so the API is the single
// place that decides what gets stored.

import { periodFor } from './periods.js';

export const STATUS_VALUES = ['done', 'carried_over', 'dropped'];
export const TYPE_VALUES = ['feature', 'bug', 'tech_debt', 'other'];
// Always required. Sprint is also required when a scrum team is in the file,
// and date_completed when a kanban team is (see missingColumnsFor).
export const REQUIRED_COLUMNS = ['team', 'ticket_id'];
export const MAX_IMPORT_ROWS = 50000;

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.status = 400;
  }
}

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function validateImportPayload(body) {
  const { rows, columnMap, statusMap = {}, typeMap = {}, newTeams = {} } = body || {};
  if (!Array.isArray(rows)) throw new ValidationError('rows must be an array of CSV row objects.');
  if (rows.length === 0) throw new ValidationError('rows is empty — nothing to import.');
  if (rows.length > MAX_IMPORT_ROWS) {
    throw new ValidationError(`Too many rows (${rows.length}); the limit is ${MAX_IMPORT_ROWS} per import.`);
  }
  if (!isPlainObject(columnMap)) throw new ValidationError('columnMap must be an object of field -> CSV header.');
  const missing = REQUIRED_COLUMNS.filter((f) => !columnMap[f]);
  if (missing.length > 0) throw new ValidationError(`columnMap is missing required fields: ${missing.join(', ')}.`);
  if (!isPlainObject(statusMap) || !isPlainObject(typeMap)) {
    throw new ValidationError('statusMap and typeMap must be objects of raw value -> normalized value.');
  }
  if (!isPlainObject(newTeams)) {
    throw new ValidationError('newTeams must be an object of team name -> { sprintType, sprintCadenceDays }.');
  }
  for (const [raw, v] of Object.entries(statusMap)) {
    if (v && !STATUS_VALUES.includes(v)) {
      throw new ValidationError(`statusMap["${raw}"] = "${v}" is not one of ${STATUS_VALUES.join(', ')}.`);
    }
  }
  for (const [raw, v] of Object.entries(typeMap)) {
    if (v && !TYPE_VALUES.includes(v)) {
      throw new ValidationError(`typeMap["${raw}"] = "${v}" is not one of ${TYPE_VALUES.join(', ')}.`);
    }
  }
  return { rows, columnMap, statusMap, typeMap, newTeams };
}

// Distinct, trimmed team names in the file (rows without one are ignored).
export function teamNamesInRows(rows, columnMap) {
  const names = new Set();
  for (const row of rows) {
    if (!isPlainObject(row)) continue;
    const name = (row[columnMap.team] ?? '').toString().trim();
    if (name) names.add(name);
  }
  return [...names];
}

// Columns a file needs given the ways of working of the teams in it: scrum
// rows are grouped by the sprint column, kanban rows into periods by
// date_completed. Returns the missing field keys.
export function missingColumnsFor(columnMap, sprintTypes) {
  const missing = [];
  if (sprintTypes.includes('scrum') && !columnMap.sprint) missing.push('sprint');
  if (sprintTypes.includes('kanban') && !columnMap.date_completed) missing.push('date_completed');
  return missing;
}

const pad = (n) => String(n).padStart(2, '0');

// Returns 'YYYY-MM-DD' or null. ISO-looking values are taken literally to
// avoid timezone shifts; anything else goes through Date parsing.
export function parseDateOnly(raw) {
  if (!raw) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(raw);
  if (iso) {
    const [, y, m, d] = iso;
    const check = new Date(Date.UTC(+y, +m - 1, +d));
    return check.getUTCMonth() === +m - 1 && check.getUTCDate() === +d ? `${y}-${m}-${d}` : null;
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())}`;
}

function parsePoints(raw) {
  const n = Number.parseFloat(raw);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

// Same semantics as the old client-side buildRecords: rows missing team,
// sprint or ticket id are skipped; unmapped statuses become 'dropped' and
// unmapped types 'other'. Duplicate team+sprint+ticket rows within one file
// collapse to the last one (the old localStorage merge did the same).
//
// teamModes: Map of team name -> { sprintType, sprintCadenceDays }. Rows for
// kanban teams ignore the sprint column: each is put in the reporting period
// containing its date_completed, and rows without a valid date are skipped
// (counted in skippedNoDate). Teams missing from the map are treated as scrum.
//
// Returns { records, skipped, skippedNoDate, duplicates, periodDates }, where
// periodDates maps `${team}\u0000${period name}` -> { startDate, endDate } for
// every period used, so the importer can store their dates.
export function buildRecords({ rows, columnMap, statusMap, typeMap }, teamModes = new Map()) {
  const byKey = new Map();
  const periodDates = new Map();
  let skipped = 0;
  let skippedNoDate = 0;

  for (const row of rows) {
    if (!isPlainObject(row)) {
      skipped++;
      continue;
    }
    const get = (field) => {
      const col = columnMap[field];
      return col ? (row[col] ?? '').toString().trim() : '';
    };

    const team = get('team');
    const ticket_id = get('ticket_id');
    const date_completed = parseDateOnly(get('date_completed'));
    const mode = teamModes.get(team);
    let sprint = get('sprint');
    if (mode?.sprintType === 'kanban' && team && ticket_id) {
      if (!date_completed) {
        skipped++;
        skippedNoDate++;
        continue;
      }
      const period = periodFor(`${date_completed}T00:00:00Z`, mode.sprintCadenceDays);
      sprint = period.name;
      periodDates.set(`${team}\u0000${sprint}`, { startDate: period.startDate, endDate: period.endDate });
    }
    if (!team || !sprint || !ticket_id) {
      skipped++;
      continue;
    }

    byKey.set(`${team}\u0000${sprint}\u0000${ticket_id}`, {
      team,
      sprint,
      ticket_id,
      story_points: parsePoints(get('story_points')),
      status: statusMap[get('status')] || 'dropped',
      type: typeMap[get('type')] || 'other',
      assignee: get('assignee') || null,
      date_completed,
    });
  }

  const records = Array.from(byKey.values());
  return { records, skipped, skippedNoDate, duplicates: rows.length - skipped - records.length, periodDates };
}

// In kanban a ticket lives in exactly one period: the one it finished in. A
// file (or sync) can list the same ticket twice with different completion
// dates, e.g. an export that includes a reopen. Those land in two periods, and
// the merge's "remove the copy in the old period" step would then delete both.
// Keeps one record per (team, ticket_id): latest completion date wins, then
// 'done' over other statuses, then the later row.
//
// records: [{ team, ticket_id, date_completed, status, ... }]
// isKanban(team) -> boolean. Scrum records pass through untouched.
export function latestKanbanCopies(records, isKanban) {
  const keep = new Map();
  const out = [];
  for (const r of records) {
    if (!isKanban(r.team)) {
      out.push(r);
      continue;
    }
    const key = `${r.team}\u0000${r.ticket_id}`;
    const prev = keep.get(key);
    const newer =
      !prev ||
      (r.date_completed ?? '') > (prev.date_completed ?? '') ||
      ((r.date_completed ?? '') === (prev.date_completed ?? '') && (r.status === 'done' || prev.status !== 'done'));
    if (newer) keep.set(key, r);
  }
  return [...out, ...keep.values()];
}
