import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

const STYLES = {
  up: { Icon: ArrowUpRight, color: 'text-emerald-400', label: 'Velocity up vs. the previous finished sprint' },
  down: { Icon: ArrowDownRight, color: 'text-rose-400', label: 'Velocity down vs. the previous finished sprint' },
  flat: { Icon: Minus, color: 'text-zinc-600', label: 'Velocity unchanged (or not enough history)' },
};

// Direction of completed points vs. the previous finished sprint.
export default function TrendArrow({ trend }) {
  const { Icon, color, label } = STYLES[trend] || STYLES.flat;
  return (
    <span className={`inline-flex ${color}`} title={label}>
      <Icon className="h-3.5 w-3.5" strokeWidth={2.25} aria-label={label} />
    </span>
  );
}
