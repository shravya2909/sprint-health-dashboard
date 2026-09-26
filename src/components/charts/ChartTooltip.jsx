import { Swatch } from './ChartFrame';

// Tooltip body shared by every chart (pass as Recharts' `content`). Recharts
// gives it { active, payload, label }; `rows` turns the hovered datum into
// [{ label, value, color?, muted? }] so each chart decides what to show, and
// `note` adds a line of context (e.g. "In progress — numbers are partial").
export default function ChartTooltip({ active, payload, label, title, rows, note }) {
  if (!active || !payload?.length) return null;
  const datum = payload[0].payload;
  const items = rows ? rows(datum) : payload.map((p) => ({ label: p.name, value: p.value, color: p.color }));
  const heading = title ? title(datum, label) : label;
  const footnote = note?.(datum);

  return (
    <div className="min-w-44 rounded border border-white/15 bg-surface/95 px-3 py-2.5 text-xs shadow-xl shadow-black/60 backdrop-blur">
      {heading && <p className="mb-1.5 font-medium text-zinc-100">{heading}</p>}
      <ul className="space-y-1">
        {items.map((item) => (
          <li key={item.label} className="flex items-center gap-2">
            {item.color && <Swatch color={item.color} pattern={item.pattern} />}
            <span className={item.muted ? 'text-zinc-500' : 'text-zinc-400'}>{item.label}</span>
            <span className={`ml-auto pl-4 font-medium tabular ${item.muted ? 'text-zinc-500' : 'text-zinc-100'}`}>{item.value}</span>
          </li>
        ))}
      </ul>
      {footnote && <p className="mt-2 border-t border-white/10 pt-1.5 text-[11px] text-zinc-500">{footnote}</p>}
    </div>
  );
}
