import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { CARD, EYEBROW } from '../../lib/uiClasses';
import { personPath } from '../../lib/paths';
import { sprintLabel } from '../../lib/units';
import { formatNumber } from '../../lib/format';
import Sparkline from '../charts/Sparkline';
import TypeBreakdownBar from '../charts/TypeBreakdownBar';

// One person's workload over the window. Neutral on purpose: no ranks, no
// ratings, no colors that imply good or bad — it's a distribution view.
export default function PersonCard({ teamId, person, unit, style }) {
  const { name, avgCompletedPerSprint, activeSprints, window, ticketCount, carryoverCount, typeBreakdown, history, completedPoints } =
    person;

  return (
    <Link
      to={personPath(teamId, name)}
      style={style}
      className={`${CARD} group block p-4 transition-colors duration-150 hover:border-white/25 hover:bg-surface-raised animate-rise`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1 truncate text-sm font-semibold text-white">
            {name}
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-zinc-700 transition-transform group-hover:translate-x-0.5 group-hover:text-zinc-400" aria-hidden="true" />
          </h3>
          <p className="mt-0.5 text-xs text-zinc-500">
            {ticketCount} {ticketCount === 1 ? 'ticket' : 'tickets'} · active in {activeSprints} of {window}{' '}
            {window === 1 ? unit.one : unit.many}
          </p>
        </div>
        <Sparkline
          points={history.map((h) => ({ label: sprintLabel(h.sprint), value: h.completed }))}
          formatValue={(v) => `${formatNumber(v)} pts completed`}
          ariaLabel={`Completed points per ${unit.one} for ${name}`}
          width={84}
          height={28}
        />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div>
          <dt className={EYEBROW}>Avg pts / {unit.one}</dt>
          <dd className="mt-1 text-lg font-semibold tabular text-white">{formatNumber(avgCompletedPerSprint)}</dd>
        </div>
        <div>
          <dt className={EYEBROW}>Carried / dropped</dt>
          <dd className="mt-1 text-lg font-semibold tabular text-white">{carryoverCount}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <p className={`${EYEBROW} mb-1.5`}>Completed work by type</p>
        {completedPoints > 0 ? (
          <TypeBreakdownBar breakdown={typeBreakdown} />
        ) : (
          <p className="text-xs text-zinc-600">Nothing completed in this window.</p>
        )}
      </div>
    </Link>
  );
}
