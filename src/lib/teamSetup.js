// Ways of working for teams being created by a CSV import. Mirrors the server
// rules in server/lib/teamSettings.js: a new team must pick scrum or kanban;
// scrum needs a sprint length, kanban's period length defaults to 14 days.

export const MIN_CADENCE_DAYS = 1;
export const MAX_CADENCE_DAYS = 90;
export const DEFAULT_CADENCE_DAYS = 14;

// Form state for one new team. cadence is the raw input text.
export const emptyTeamSetup = () => ({ sprintType: '', cadence: String(DEFAULT_CADENCE_DAYS) });

export function isValidCadence(text) {
  const n = Number(text);
  return text !== '' && Number.isInteger(n) && n >= MIN_CADENCE_DAYS && n <= MAX_CADENCE_DAYS;
}

// Returns an error message for an incomplete setup, else null.
export function teamSetupError(setup) {
  if (!setup?.sprintType) return 'Choose Scrum or Kanban.';
  if (!isValidCadence(setup.cadence)) {
    return `${setup.sprintType === 'kanban' ? 'Period' : 'Sprint'} length must be a whole number of days from ${MIN_CADENCE_DAYS} to ${MAX_CADENCE_DAYS}.`;
  }
  return null;
}

// { [name]: setup } -> the import API's newTeams payload.
export function toNewTeamsPayload(setups, names) {
  return Object.fromEntries(
    names.map((name) => [name, { sprintType: setups[name].sprintType, sprintCadenceDays: Number(setups[name].cadence) }])
  );
}
