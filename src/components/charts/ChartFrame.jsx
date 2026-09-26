import { CARD } from '../../lib/uiClasses';

// Title, one-line explanation, legend and controls for a chart, in the same
// place on every chart. The legend is plain HTML (not Recharts'), so it lines
// up with the title instead of floating under the plot.
//
// legend: [{ label, color, pattern?: 'hatch' | 'dash' }]
export default function ChartFrame({ title, description, legend, controls, children, className = '', footer }) {
  return (
    <section className={`${CARD} p-5 animate-rise ${className}`}>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-[13px] font-semibold text-white">{title}</h3>
          {description && <p className="mt-0.5 text-[13px] text-zinc-500">{description}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {legend && <Legend items={legend} />}
          {controls}
        </div>
      </div>
      <div className="mt-4">{children}</div>
      {footer && <div className="mt-3 border-t border-white/5 pt-3 text-xs text-zinc-500">{footer}</div>}
    </section>
  );
}

export function Legend({ items }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 text-xs text-zinc-400">
      {items.map((item) => (
        <li key={item.label} className="inline-flex items-center gap-1.5">
          <Swatch {...item} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

export function Swatch({ color, pattern }) {
  if (pattern === 'dash') {
    return <span className="inline-block w-3 border-t border-dashed" style={{ borderColor: color }} aria-hidden="true" />;
  }
  return (
    <span
      className={`inline-block h-2 w-2 rounded-[2px] ${pattern === 'hatch' ? 'bg-hatch ring-1 ring-inset ring-white/30' : ''}`}
      style={pattern === 'hatch' ? undefined : { background: color }}
      aria-hidden="true"
    />
  );
}
