// Shared date helpers. The API speaks 'YYYY-MM-DD' for date-only values.

export const DAY_MS = 24 * 60 * 60 * 1000;

// Date | ISO string | null -> 'YYYY-MM-DD' (UTC) | null.
// Prisma returns @db.Date columns as midnight-UTC Dates, so UTC is correct there too.
export const toYmd = (value) => (value ? new Date(value).toISOString().slice(0, 10) : null);
