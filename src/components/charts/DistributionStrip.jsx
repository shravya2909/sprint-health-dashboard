import { CHART_INK, CHART_SURFACE } from '../../lib/chartColors';

// Where one team's value sits among every team's value: faint dots for the
// other teams, a bright ringed dot for this one, a tick at the org median.
// Deliberately small and monochrome — context, not a scoreboard.
export default function DistributionStrip({ value, values, median, domain = [0, 100], title, width = 96, height = 14 }) {
  if (value === null || value === undefined) return null;
  const pad = 5;
  const [lo, hi] = domain;
  const x = (v) => pad + ((Math.min(Math.max(v, lo), hi) - lo) / (hi - lo || 1)) * (width - pad * 2);
  const cy = height / 2;
  const others = values.filter((v) => v !== null && v !== undefined);

  return (
    <svg width={width} height={height} role="img" aria-label={title} className="block shrink-0 overflow-visible">
      <title>{title}</title>
      <line x1={pad} x2={width - pad} y1={cy} y2={cy} stroke={CHART_INK.baseline} strokeWidth={1} />
      {median !== null && median !== undefined && (
        <line x1={x(median)} x2={x(median)} y1={cy - 5} y2={cy + 5} stroke={CHART_INK.muted} strokeWidth={1} />
      )}
      {others.map((v, i) => (
        <circle key={i} cx={x(v)} cy={cy} r={3} fill={CHART_INK.faint} />
      ))}
      <circle cx={x(value)} cy={cy} r={4} fill={CHART_INK.primary} stroke={CHART_SURFACE} strokeWidth={2} />
    </svg>
  );
}
