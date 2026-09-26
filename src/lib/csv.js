import Papa from 'papaparse';

// Client-side limits, checked before anything is sent. MAX_ROWS matches the
// server's MAX_IMPORT_ROWS (server/lib/records.js).
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
export const MAX_ROWS = 50000;

// Parses a CSV File into row objects keyed by header, plus the ordered list of
// headers found. Headers are trimmed ("Team " matches "Team"). `malformedRows`
// counts rows whose column count didn't match the header row; they're still
// returned, and the server skips any that lack team, sprint or ticket id.
export function parseCsvFile(file) {
  return new Promise((resolve, reject) => {
    Papa.parse(file, {
      header: true,
      skipEmptyLines: 'greedy', // also skips whitespace-only lines
      transformHeader: (h) => h.trim(),
      complete: (results) => {
        const malformed = new Set(
          results.errors.filter((e) => e.type === 'FieldMismatch' && e.row !== undefined).map((e) => e.row)
        );
        resolve({
          rows: results.data,
          headers: (results.meta.fields || []).filter((h) => h !== ''),
          malformedRows: malformed.size,
        });
      },
      error: (err) => reject(err),
    });
  });
}

// Keeps only the columns the mapping uses, so the import request stays small.
export function pickMappedColumns(rows, columnMap) {
  const cols = [...new Set(Object.values(columnMap).filter(Boolean))];
  return rows.map((row) => Object.fromEntries(cols.map((c) => [c, row[c]])));
}
