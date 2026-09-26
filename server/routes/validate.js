const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Guards :id params before they reach Postgres, which would reject a malformed
// uuid with a 500 instead of the 404 the client should see.
export const isUuid = (v) => typeof v === 'string' && UUID_RE.test(v);
