import { CONFIDENCE } from '../../lib/mapping';

const STYLES = {
  [CONFIDENCE.HIGH]: { dot: 'bg-emerald-400', text: 'text-emerald-400' },
  [CONFIDENCE.MEDIUM]: { dot: 'bg-amber-400', text: 'text-amber-400' },
  [CONFIDENCE.LOW]: { dot: 'bg-orange-500', text: 'text-orange-400' },
  [CONFIDENCE.MANUAL]: { dot: 'bg-zinc-400', text: 'text-zinc-400' },
  [CONFIDENCE.NONE]: { dot: 'bg-rose-400', text: 'text-rose-400' },
};

// Dot + label: green = clear match, amber = worth a look (fuzzy / AI / broad
// keyword), grey = set by you, red = nothing matched.
export default function ConfidenceIndicator({ level, label, title }) {
  const style = STYLES[level] || STYLES[CONFIDENCE.NONE];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-[11px] font-medium ${style.text}`} title={title}>
      <span className={`h-1.5 w-1.5 rounded-full ${style.dot}`} aria-hidden="true" />
      {label}
    </span>
  );
}
