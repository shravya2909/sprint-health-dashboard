import { ValidationError } from './records.js';

export const SPRINT_TYPES = ['scrum', 'kanban'];
export const MIN_CADENCE_DAYS = 1;
export const MAX_CADENCE_DAYS = 90;
export const DEFAULT_CADENCE_DAYS = 14;
export const MAX_TEAM_NAME_LENGTH = 100;

const EDITABLE_FIELDS = ['name', 'sprintType', 'sprintCadenceDays'];
const CREATE_FIELDS = ['name', 'sprintType', 'sprintCadenceDays'];

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function readName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new ValidationError('name must be a non-empty string.');
  if (name.length > MAX_TEAM_NAME_LENGTH) {
    throw new ValidationError(`name must be at most ${MAX_TEAM_NAME_LENGTH} characters.`);
  }
  return name;
}

function readSprintType(value) {
  if (!SPRINT_TYPES.includes(value)) {
    throw new ValidationError(`sprintType must be one of: ${SPRINT_TYPES.join(', ')}.`);
  }
  return value;
}

function readCadence(value) {
  if (!Number.isInteger(value) || value < MIN_CADENCE_DAYS || value > MAX_CADENCE_DAYS) {
    throw new ValidationError(`sprintCadenceDays must be a whole number from ${MIN_CADENCE_DAYS} to ${MAX_CADENCE_DAYS}.`);
  }
  return value;
}

// Validates a PATCH /api/teams/:teamId body and returns the Prisma update data.
// Only the fields present are changed.
export function validateTeamPatch(body) {
  if (!isPlainObject(body)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  const unknown = Object.keys(body).filter((k) => !EDITABLE_FIELDS.includes(k));
  if (unknown.length > 0) {
    throw new ValidationError(`Unknown field(s): ${unknown.join(', ')}. Editable fields: ${EDITABLE_FIELDS.join(', ')}.`);
  }
  if (!EDITABLE_FIELDS.some((k) => k in body)) {
    throw new ValidationError(`Nothing to update. Send at least one of: ${EDITABLE_FIELDS.join(', ')}.`);
  }
  const data = {};
  if ('name' in body) data.name = readName(body.name);
  if ('sprintType' in body) data.sprintType = readSprintType(body.sprintType);
  if ('sprintCadenceDays' in body) data.sprintCadenceDays = readCadence(body.sprintCadenceDays);
  return data;
}

// Settings for a team being created (POST /api/teams, or a new team in a CSV
// import). sprintType is required. sprintCadenceDays is the sprint length and
// is required for scrum; for kanban it's the reporting period length and
// defaults to 14 days. Returns { sprintType, sprintCadenceDays }.
export function validateNewTeamSettings(body, { label = 'team' } = {}) {
  if (!isPlainObject(body)) throw new ValidationError(`Settings for ${label} must be an object.`);
  if (!('sprintType' in body)) {
    throw new ValidationError(`sprintType is required for ${label} (one of: ${SPRINT_TYPES.join(', ')}).`);
  }
  const sprintType = readSprintType(body.sprintType);
  const hasCadence = body.sprintCadenceDays !== undefined && body.sprintCadenceDays !== null;
  if (sprintType === 'scrum' && !hasCadence) {
    throw new ValidationError(`sprintCadenceDays (sprint length in days) is required for scrum ${label}.`);
  }
  return { sprintType, sprintCadenceDays: hasCadence ? readCadence(body.sprintCadenceDays) : DEFAULT_CADENCE_DAYS };
}

// Validates a POST /api/teams body. Returns { name, sprintType, sprintCadenceDays }.
export function validateNewTeam(body) {
  if (!isPlainObject(body)) throw new ValidationError('Request body must be a JSON object.');
  const unknown = Object.keys(body).filter((k) => !CREATE_FIELDS.includes(k));
  if (unknown.length > 0) {
    throw new ValidationError(`Unknown field(s): ${unknown.join(', ')}. Allowed fields: ${CREATE_FIELDS.join(', ')}.`);
  }
  const name = readName(body.name);
  return { name, ...validateNewTeamSettings(body, { label: 'the team' }) };
}

// Whether a settings change means a kanban team's periods must be rebuilt:
// switching to kanban, or changing a kanban team's period length.
export function needsPeriodRebuild(team, data) {
  const type = data.sprintType ?? team.sprintType;
  if (type !== 'kanban') return false;
  return team.sprintType !== 'kanban' || (data.sprintCadenceDays ?? team.sprintCadenceDays) !== team.sprintCadenceDays;
}

// A team syncing from an issue tracker has its sprint type set by each sync
// (cycles/iterations -> scrum, none -> kanban), and a synced kanban team's
// periods are keyed by its cadence: changing it would re-bucket future syncs
// into new periods while the old ones stay, double-counting work. Returns an
// error message for a change that isn't allowed, else null.
export function syncConflict(team, data) {
  if (!team.syncProvider) return null;
  if ('sprintType' in data && data.sprintType !== team.sprintType) {
    return 'This team syncs from an issue tracker, which sets its sprint type on every sync. Disconnect the integration to change it.';
  }
  if ('sprintCadenceDays' in data && data.sprintCadenceDays !== team.sprintCadenceDays && team.sprintType === 'kanban') {
    return "This team's periods come from an issue tracker sync and are keyed by the current period length. Disconnect the integration to change it.";
  }
  return null;
}
