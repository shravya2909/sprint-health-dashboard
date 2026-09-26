import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { TABLE_WRAP, TH, TD, TD_BASE, TR } from '../../lib/uiClasses';
import { completionRateTone } from '../../lib/thresholds';
import { toneClasses } from '../../lib/tone';
import { STATUS } from '../../lib/chartColors';
import { formatNumber, formatPct } from '../../lib/format';
import { sprintLabel, sprintUnit } from '../../lib/units';
import { sprintPath } from '../../lib/paths';
import GoalStatusIcon from './GoalStatusIcon';
import { PhaseBadge } from '../ui/Badge';

const TONE_BAR = { good: STATUS.good, warning: STATUS.warning, bad: STATUS.critical, neutral: '#71717a' };

// Completion % with a thin bar, so the column scans as a shape, not a list of numbers.
function CompletionCell({ sprint }) {
  const partial = sprint.inProgress || sprint.upcoming;
  const tone = partial ? 'neutral' : completionRateTone(sprint.ticketCount > 0 ? sprint.completionPct : null);
  const pct = sprint.ticketCount > 0 ? sprint.completionPct : null;
  return (
    <td className={`${TD_BASE} ${partial ? 'text-zinc-500' : toneClasses(tone).text} font-medium`}>
      <span className="flex items-center gap-2.5">
        <span className="w-9 tabular">{formatPct(pct)}</span>
        <span className="hidden h-1 w-16 overflow-hidden rounded-full bg-white/[0.06] sm:block" aria-hidden="true">
          {pct !== null && (
            <span
              className={`block h-full origin-left rounded-full animate-[grow_600ms_var(--ease-out-quart)_both] ${partial ? 'bg-hatch' : ''}`}
              style={{ width: `${Math.min(pct, 100)}%`, background: partial ? undefined : TONE_BAR[tone] }}
            />
          )}
        </span>
      </span>
    </td>
  );
}

// Every sprint (or period), newest first. Rows open the sprint.
export default function SprintTable({ sprints, teamId, sprintType }) {
  const navigate = useNavigate();
  const unit = sprintUnit(sprintType);
  const rows = [...sprints].reverse();

  return (
    <section className="animate-rise" aria-labelledby="sprints-heading">
      <div className="mb-3 flex items-baseline justify-between">
        <h2 id="sprints-heading" className="text-[13px] font-semibold text-white">
          {unit.Many}
        </h2>
        <span className="text-xs text-zinc-600">{rows.length} total</span>
      </div>
      <div className={`${TABLE_WRAP} max-h-[30rem] overflow-y-auto`}>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={TH}>{unit.One}</th>
              <th className={`${TH} text-right`}>Committed</th>
              <th className={`${TH} text-right`}>Completed</th>
              <th className={TH}>Completion</th>
              <th className={`${TH} text-right`}>Tickets</th>
              <th className={`${TH} text-right`}>Carried over</th>
              <th className={TH}>Goal</th>
              <th className={TH}>
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((s) => {
              const to = sprintPath(teamId, s.sprintId);
              return (
                <tr key={s.sprintId} className={`${TR} group cursor-pointer`} onClick={() => navigate(to)}>
                  <td className={`${TD_BASE} font-medium text-white`}>
                    <span className="flex items-center gap-2">
                      <Link to={to} className="outline-offset-4" onClick={(e) => e.stopPropagation()}>
                        {sprintLabel(s.sprint)}
                      </Link>
                      <PhaseBadge sprint={s} />
                    </span>
                  </td>
                  <td className={`${TD} text-right tabular`}>{formatNumber(s.committed)}</td>
                  <td className={`${TD} text-right tabular`}>{formatNumber(s.completed)}</td>
                  <CompletionCell sprint={s} />
                  <td className={`${TD} text-right tabular`}>{s.ticketCount}</td>
                  <td className={`${TD} text-right tabular`}>
                    {s.carriedOverCount > 0 ? s.carriedOverCount : <span className="text-zinc-600">0</span>}
                  </td>
                  <td className={TD}>
                    <GoalStatusIcon goal={s.sprintGoal} goalMet={s.goalMet} />
                  </td>
                  <td className={`${TD} w-8 text-right`}>
                    <ChevronRight
                      className="ml-auto h-4 w-4 text-zinc-700 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-zinc-400"
                      aria-hidden="true"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
