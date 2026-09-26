// Errors raised by integration code. `code` is stable and machine-readable
// (the frontend can branch on it); `message` is shown to the user as-is, so
// keep it actionable. `status` is the HTTP status the API responds with.
export class IntegrationError extends Error {
  constructor(code, message, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const ERROR_CODES = {
  NOT_CONFIGURED: 'NOT_CONFIGURED', // server is missing INTEGRATION_ENCRYPTION_KEY
  INVALID_API_KEY: 'INVALID_API_KEY',
  NO_TEAMS: 'NO_TEAMS',
  UNKNOWN_REMOTE_TEAM: 'UNKNOWN_REMOTE_TEAM',
  NOT_CONNECTED: 'NOT_CONNECTED',
  SYNC_IN_PROGRESS: 'SYNC_IN_PROGRESS',
  RATE_LIMITED: 'RATE_LIMITED',
  PROVIDER_UNREACHABLE: 'PROVIDER_UNREACHABLE',
  PROVIDER_ERROR: 'PROVIDER_ERROR',
  KEY_UNREADABLE: 'KEY_UNREADABLE', // stored key can't be decrypted (secret changed)
};
