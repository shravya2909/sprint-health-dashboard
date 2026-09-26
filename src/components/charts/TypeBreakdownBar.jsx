import { TYPE_COLORS } from '../../lib/chartColors';
import { TYPE_LABELS } from '../../lib/badgeStyles';

const TYPE_ORDER = ['feature', 'bug', 'tech_debt', 'other']; // fixed, never re-sorted

const formatPts = (n) => `${Math.round(n * 10) / 10} pts`;
const formatPct = (pct) => (pct === null ? '—' : `${Math.round(pct)}%`);

function byType(breakdown) {
  const map = new Map(breakdown.map((b) => [b.type, b]));
  return TYPE_ORDER.map((type) => map.get(type) || { type, points: 0, pct: null });
}

// Stacked horizontal bar of completed points by ticket type, 2px surface gaps
// between segments. breakdown: [{ type, points, pct }]
export default function TypeBreakdownBar({ breakdown, height = 8 }) {
  const segments = byType(breakdown).filter((s) => s.points > 0);
  if (segments.length === 0) {
    return (
      <div
        className="w-full rounded-full bg-white/5"
        style={{ height }}
        title="No completed points in this period"
        aria-label="No completed points"
      />
    );
  }
  return (
    <div className="flex w-full gap-[2px]" style={{ height }} role="img" aria-label={describe(segments)}>
      {segments.map((s) => (
        <div
          key={s.type}
          className="h-full first:rounded-l-full last:rounded-r-full"
          style={{ flexGrow: s.points, flexBasis: 0, minWidth: 4, background: TYPE_COLORS[s.type] }}
          title={`${TYPE_LABELS[s.type]}: ${formatPts(s.points)} (${formatPct(s.pct)})`}
        />
      ))}
    </div>
  );
}

function describe(segments) {
  return segments.map((s) => `${TYPE_LABELS[s.type]} ${formatPct(s.pct)}`).join(', ');
}

// Legend for the type colors. Text stays in text ink; the swatch carries identity.
export function TypeLegend({ className = '' }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400 ${className}`}>
      {TYPE_ORDER.map((type) => (
        <span key={type} className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-sm" style={{ background: TYPE_COLORS[type] }} />
          {TYPE_LABELS[type]}
        </span>
      ))}
    </div>
  );
}

// Full table-style breakdown for the person detail page.
export function TypeBreakdownList({ breakdown }) {
  return (
    <ul className="divide-y divide-white/5">
      {byType(breakdown).map((s) => (
        <li key={s.type} className="flex items-center gap-3 py-2 text-sm">
          <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: TYPE_COLORS[s.type] }} />
          <span className="text-zinc-300">{TYPE_LABELS[s.type]}</span>
          <span className="ml-auto tabular-nums text-zinc-400">{formatPts(s.points)}</span>
          <span className="w-12 text-right tabular-nums text-zinc-500">{formatPct(s.pct)}</span>
        </li>
      ))}
    </ul>
  );
}
