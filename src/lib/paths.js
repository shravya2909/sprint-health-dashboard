// URL builders. Every link to a team, sprint or person goes through these, so
// ids and free-text names are always encoded the same way.
const enc = encodeURIComponent;

export const ORG_PATH = '/';
export const UPLOAD_PATH = '/upload';
export const teamPath = (teamId) => `/team/${enc(teamId)}`;
export const sprintPath = (teamId, sprintId) => `${teamPath(teamId)}/sprint/${enc(sprintId)}`;
export const teamPeoplePath = (teamId) => `${teamPath(teamId)}/people`;
export const teamSettingsPath = (teamId) => `${teamPath(teamId)}/settings`;
export const personPath = (teamId, name) => `${teamPeoplePath(teamId)}/${enc(name)}`;
