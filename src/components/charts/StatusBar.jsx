import { TICKET_STATUS_COLORS } from '../../lib/chartColors';
import { STATUS_LABELS } from '../../lib/badgeStyles';
import { formatPct } from '../../lib/format';

const ORDER = ['done', 'carried_over', 'dropped'];

// Where a sprint's committed points ended up: done / carried over / dropped,
// as one segmented bar. Segments grow in on mount.
// points: { done, carried_over, dropped }
export default function StatusBar({ points, height = 8, showLegend = true }) {
  const total = ORDER.reduce((sum, k) => sum + (points[k] || 0), 0);
  const segments = ORDER.map((key) => ({ key, value: points[key] || 0 })).filter((s) => s.value > 0);
  const describe = segments.map((s) => `${STATUS_LABELS[s.key]} ${formatPct((s.value / total) * 100)}`).join(', ');

  return (
    <div>
      <div
        className="flex w-full gap-[2px] overflow-hidden rounded-sm bg-white/5"
        style={{ height }}
        role="img"
        aria-label={total > 0 ? `Committed points: ${describe}` : 'No committed points'}
      >
        {segments.map((s, i) => (
          <div
            key={s.key}
            className="h-full origin-left animate-[grow_700ms_var(--ease-out-quart)_both]"
            style={{ width: `${(s.value / total) * 100}%`, background: TICKET_STATUS_COLORS[s.key], animationDelay: `${i * 80}ms` }}
            title={`${STATUS_LABELS[s.key]}: ${Math.round(s.value * 10) / 10} pts`}
          />
        ))}
      </div>
      {showLegend && total > 0 && (
        <ul className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500">
          {segments.map((s) => (
            <li key={s.key} className="inline-flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-[2px]" style={{ background: TICKET_STATUS_COLORS[s.key] }} aria-hidden="true" />
              {STATUS_LABELS[s.key]}
              <span className="tabular text-zinc-300">{formatPct((s.value / total) * 100)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
