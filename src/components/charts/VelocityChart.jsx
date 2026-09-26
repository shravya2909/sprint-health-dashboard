import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList, ReferenceLine } from 'recharts';
import ChartFrame from './ChartFrame';
import ChartTooltip from './ChartTooltip';
import { VELOCITY_COLORS, CHART_INK, AXIS_PROPS, CHART_ANIMATION } from '../../lib/chartColors';
import { sprintLabel } from '../../lib/units';
import { formatPct, formatPoints, round1 } from '../../lib/format';

// Committed vs. completed points per sprint.
//
// sprints: [{ sprintId, sprint, committed, completed, inProgress?, upcoming? }]
//   Upcoming sprints are skipped; the running one is drawn hatched, because its
//   numbers are still moving.
// average: optional value for a dashed "average velocity" line.
// onSelect(sprint): makes bars clickable (e.g. open the sprint).
// showShortfall: small "−N" labels where completed fell short. Off for the
//   per-person chart, which is a workload view rather than a commitment check.
export default function VelocityChart({
  sprints,
  title = 'Velocity',
  description,
  committedName = 'Committed',
  completedName = 'Completed',
  average = null,
  averageLabel = 'avg',
  showShortfall = true,
  onSelect,
  height = 280,
}) {
  const data = sprints.filter((s) => !s.upcoming);
  const hasRunning = data.some((s) => s.inProgress);
  const legend = [
    { label: committedName, color: VELOCITY_COLORS.committed },
    { label: completedName, color: VELOCITY_COLORS.completed },
    ...(average ? [{ label: `Average (${formatPoints(average)})`, color: CHART_INK.muted, pattern: 'dash' }] : []),
    ...(hasRunning ? [{ label: 'In progress', pattern: 'hatch' }] : []),
  ];
  const clickable = onSelect ? { onClick: (d) => onSelect(d.payload ?? d), cursor: 'pointer' } : {};

  return (
    <ChartFrame title={title} description={description} legend={legend}>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 18, right: 4, left: -8, bottom: 0 }} barGap={3} barCategoryGap="22%">
          <defs>
            <pattern id="velocity-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill={VELOCITY_COLORS.completed} fillOpacity={0.18} />
              <line x1="0" y1="0" x2="0" y2="6" stroke={VELOCITY_COLORS.completed} strokeOpacity={0.55} strokeWidth="2" />
            </pattern>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART_INK.gridline} />
          <XAxis dataKey="sprint" {...AXIS_PROPS} tickFormatter={sprintLabel} interval="preserveStartEnd" minTickGap={12} />
          <YAxis {...AXIS_PROPS} axisLine={false} width={40} allowDecimals={false} />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            content={
              <ChartTooltip
                title={(d) => sprintLabel(d.sprint)}
                rows={(d) => [
                  { label: committedName, value: formatPoints(d.committed), color: VELOCITY_COLORS.committed },
                  { label: completedName, value: formatPoints(d.completed), color: VELOCITY_COLORS.completed },
                  ...(d.committed > 0 ? [{ label: 'Completion', value: formatPct((d.completed / d.committed) * 100), muted: true }] : []),
                ]}
                note={(d) =>
                  d.inProgress ? 'In progress — numbers are partial and not used for averages or trends.' : onSelect ? 'Click to open' : null
                }
              />
            }
          />
          {average > 0 && (
            <ReferenceLine
              y={average}
              stroke={CHART_INK.muted}
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
              label={{ value: `${averageLabel} ${round1(average)}`, position: 'insideTopRight', fill: CHART_INK.muted, fontSize: 10 }}
            />
          )}
          <Bar dataKey="committed" name={committedName} fill={VELOCITY_COLORS.committed} radius={[2, 2, 0, 0]} {...clickable} {...CHART_ANIMATION}>
            {data.map((d) => (
              <Cell key={d.sprintId} fillOpacity={d.inProgress ? 0.5 : 1} />
            ))}
          </Bar>
          <Bar dataKey="completed" name={completedName} fill={VELOCITY_COLORS.completed} radius={[2, 2, 0, 0]} {...clickable} {...CHART_ANIMATION}>
            {data.map((d) => (
              <Cell key={d.sprintId} fill={d.inProgress ? 'url(#velocity-hatch)' : VELOCITY_COLORS.completed} />
            ))}
            {showShortfall && (
              <LabelList
                dataKey="completed"
                position="top"
                content={({ x, y, width, index }) => {
                  const d = data[index];
                  const gap = d ? Math.round(d.committed - d.completed) : 0;
                  if (!d || d.inProgress || gap <= 0) return null;
                  return (
                    <text x={x + width / 2} y={y - 5} textAnchor="middle" fill={VELOCITY_COLORS.shortfall} fillOpacity={0.85} fontSize={10} fontWeight={500}>
                      −{gap}
                    </text>
                  );
                }}
              />
            )}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
