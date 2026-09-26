import { CHART_INK, CHART_SURFACE } from '../../lib/chartColors';

// Tiny single-series line: 2px line in the de-emphasis ink, end dot in the
// accent with a surface ring. Each point has a hover target with a tooltip.
// points: [{ label, value }]
export default function Sparkline({ points, width = 120, height = 32, formatValue = (v) => v, ariaLabel }) {
  if (points.length === 0) return null;
  const pad = 5; // room for the end dot + ring
  const max = Math.max(...points.map((p) => p.value), 0);
  const stepX = points.length > 1 ? (width - pad * 2) / (points.length - 1) : 0;
  const x = (i) => (points.length > 1 ? pad + i * stepX : width / 2);
  const y = (v) => (max > 0 ? height - pad - (v / max) * (height - pad * 2) : height - pad);
  const path = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const last = points[points.length - 1];
  const hitWidth = points.length > 1 ? stepX : width;

  return (
    <svg width={width} height={height} role="img" aria-label={ariaLabel} className="block overflow-visible">
      {/* Baseline so a run of zeros still reads as a line on the floor. */}
      <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke={CHART_INK.gridline} strokeWidth={1} />
      <path d={path} fill="none" stroke={CHART_INK.muted} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle
        cx={x(points.length - 1)}
        cy={y(last.value)}
        r={4}
        fill={CHART_INK.primary}
        stroke={CHART_SURFACE}
        strokeWidth={2}
      />
      {points.map((p, i) => (
        <rect
          key={i}
          x={x(i) - hitWidth / 2}
          y={0}
          width={hitWidth}
          height={height}
          fill="transparent"
        >
          <title>{`${p.label}: ${formatValue(p.value)}`}</title>
        </rect>
      ))}
    </svg>
  );
}
