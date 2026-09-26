import { Link } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';
import { CARD, EYEBROW } from '../../lib/uiClasses';
import { toneClasses } from '../../lib/tone';
import { formatDeltaPts } from '../../lib/format';

const SIGNAL_TONES = ['good', 'warning', 'bad'];

// Change since the previous period, colored by whether it's an improvement.
// delta: { value, betterWhen: 'up' | 'down', suffix?: 'pts', label?: 'vs Sprint 25' }
function Delta({ value, betterWhen = 'up', suffix = '', label }) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const rounded = Math.round(value);
  const flat = rounded === 0;
  const improved = betterWhen === 'up' ? rounded > 0 : rounded < 0;
  const color = flat ? 'text-zinc-500' : improved ? 'text-emerald-400' : 'text-rose-400';
  const Icon = rounded >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <span className={`inline-flex items-center gap-0.5 font-medium tabular ${color}`}>
        {!flat && <Icon className="h-3 w-3" aria-hidden="true" />}
        {formatDeltaPts(value)}
        {suffix}
      </span>
      {label && <span className="text-zinc-600">{label}</span>}
    </span>
  );
}

// Headline number. `tone` adds a small status dot (good / warning / bad) — the
// number itself stays white, so color is reserved for the signal.
//
// detail: quiet line under the number (which sprint it's from, a breakdown).
// delta:  see Delta above. to: makes the whole card a link.
export default function StatCard({ label, value, detail, delta, icon: Icon, tone = 'neutral', to, style }) {
  const t = toneClasses(tone);
  const signal = SIGNAL_TONES.includes(tone);
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className={EYEBROW}>{label}</span>
        {signal ? (
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot} shadow-[0_0_0_3px_rgba(0,0,0,1)]`} title={tone} />
        ) : (
          Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-600" strokeWidth={2} aria-hidden="true" />
        )}
      </div>
      <div className="mt-2.5 text-[26px] font-semibold leading-none tracking-tight text-white tabular">{value}</div>
      {(detail || delta) && (
        <div className="mt-2 flex min-h-4 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
          {delta && <Delta {...delta} />}
          {detail && <span className="truncate">{detail}</span>}
        </div>
      )}
    </>
  );

  const className = `${CARD} block p-5 transition-colors duration-150 animate-rise`;
  return to ? (
    <Link to={to} className={`${className} hover:border-white/25 hover:bg-surface-raised`} style={style}>
      {body}
    </Link>
  ) : (
    <div className={className} style={style}>
      {body}
    </div>
  );
}
