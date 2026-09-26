import { CheckCircle2, MinusCircle, XCircle, Circle } from 'lucide-react';
import { GOAL_LABELS } from '../../lib/badgeStyles';

const ICONS = {
  met: { Icon: CheckCircle2, className: 'text-emerald-400' },
  partially_met: { Icon: MinusCircle, className: 'text-amber-400' },
  not_met: { Icon: XCircle, className: 'text-rose-400' },
};

// Compact goal indicator for tables. Hovering shows the status and goal text.
export default function GoalStatusIcon({ goal, goalMet }) {
  if (!goal && !goalMet) {
    return <span className="text-zinc-700" title="No goal set">—</span>;
  }
  const { Icon, className } = ICONS[goalMet] || { Icon: Circle, className: 'text-zinc-600' };
  const label = GOAL_LABELS[goalMet] || 'Not assessed';
  return (
    <span className="inline-flex" title={goal ? `${label}: ${goal}` : label}>
      <Icon className={`h-4 w-4 ${className}`} aria-label={label} />
    </span>
  );
}
