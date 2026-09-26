// Presentation-only helpers: map an already-computed metric to a semantic
// tone ('good' | 'warning' | 'bad') for coloring. No calculation logic here —
// callers pass in numbers computed by the backend (server/lib/stats.js).

export function completionRateTone(pct) {
  if (pct === null || pct === undefined) return 'neutral';
  if (pct >= 80) return 'good';
  if (pct >= 60) return 'warning';
  return 'bad';
}

// Lower carryover is better, so the scale runs the opposite direction.
export function carryoverRateTone(pct) {
  if (pct === null || pct === undefined) return 'neutral';
  if (pct <= 15) return 'good';
  if (pct <= 30) return 'warning';
  return 'bad';
}
