// Display formatting. Every number on screen goes through here so rounding and
// empty values ("—") are consistent across pages.

export const EMPTY = '—';

const isNum = (n) => typeof n === 'number' && Number.isFinite(n);

export const round1 = (n) => Math.round(n * 10) / 10;

// 12.34 -> "12.3"; null -> "—"
export const formatNumber = (n) => (isNum(n) ? String(round1(n)) : EMPTY);

// 12.34 -> "12.3 pts"
export const formatPoints = (n) => (isNum(n) ? `${round1(n)} pts` : EMPTY);

// 71.6 -> "72%"
export const formatPct = (n) => (isNum(n) ? `${Math.round(n)}%` : EMPTY);

// Signed percentage-point change: +4, −12 (true minus sign).
export function formatDeltaPts(delta) {
  if (!isNum(delta)) return EMPTY;
  const r = Math.round(delta);
  if (r === 0) return '±0';
  return `${r > 0 ? '+' : '−'}${Math.abs(r)}`;
}

// plural(1, 'ticket') -> "1 ticket"; plural(3, 'entry', 'entries') -> "3 entries"
export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;

// 1 -> "1st", 22 -> "22nd", 75 -> "75th" (rounds first).
export function ordinal(n) {
  const r = Math.round(n);
  const mod100 = r % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${r}th`;
  return `${r}${{ 1: 'st', 2: 'nd', 3: 'rd' }[r % 10] || 'th'}`;
}

// "just now", "5 minutes ago", "3 hours ago", "2 days ago", then a date.
export function timeAgo(iso, now = Date.now()) {
  if (!iso) return null;
  const seconds = Math.round((now - new Date(iso).getTime()) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? '' : 's'} ago`;
  return `on ${new Date(iso).toLocaleDateString()}`;
}

// Whole days from today (UTC) to a 'YYYY-MM-DD' date: 0 = today, 1 = tomorrow.
export function daysUntil(ymd, now = new Date()) {
  if (!ymd) return null;
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.round((Date.parse(`${ymd}T00:00:00Z`) - today) / 86_400_000);
}

// "ends today", "ends tomorrow", "3 days left"
export function endsInLabel(endYmd, now) {
  const d = daysUntil(endYmd, now);
  if (d === null) return null;
  if (d <= 0) return 'ends today';
  if (d === 1) return 'ends tomorrow';
  return `${d} days left`;
}
