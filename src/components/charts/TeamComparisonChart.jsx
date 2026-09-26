import { useNavigate } from 'react-router-dom';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, ReferenceLine, LabelList } from 'recharts';
import ChartFrame from './ChartFrame';
import ChartTooltip from './ChartTooltip';
import { STATUS, CHART_INK, AXIS_PROPS, CHART_ANIMATION } from '../../lib/chartColors';
import { completionRateTone } from '../../lib/thresholds';
import { sprintTitle } from '../../lib/units';
import { formatPct } from '../../lib/format';
import { teamPath } from '../../lib/paths';

const NEUTRAL_BAR = '#a1a1aa';

// Completion rate of each team's latest closed sprint, one horizontal bar per
// team (alphabetical — it's context, not a leaderboard), with the org median
// marked. Only teams below the "at risk" line get color, so a struggling team
// stands out and the rest stay quiet.
export default function TeamComparisonChart({ teamSummaries, unit, median = null }) {
  const navigate = useNavigate();
  const data = [...teamSummaries]
    .sort((a, b) => a.team.localeCompare(b.team))
    .map((t) => ({
      teamId: t.teamId,
      team: t.team,
      completionPct: t.latest ? t.latest.completionPct : null,
      latestLabel: t.latest ? sprintTitle(t.latest.sprint, t.sprintType) : null,
    }));
  const rowHeight = 34;

  return (
    <ChartFrame
      title="Completion by team"
      description={`Share of committed points completed in each team's latest finished ${unit.one}.`}
      legend={[
        { label: 'Below 60%', color: STATUS.critical },
        ...(median !== null ? [{ label: `Org median (${formatPct(median)})`, color: CHART_INK.muted, pattern: 'dash' }] : []),
      ]}
    >
      <ResponsiveContainer width="100%" height={Math.max(120, data.length * rowHeight + 32)}>
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 44, left: 0, bottom: 0 }} barCategoryGap={9}>
          <CartesianGrid horizontal={false} stroke={CHART_INK.gridline} />
          <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickFormatter={(v) => `${v}%`} {...AXIS_PROPS} />
          <YAxis type="category" dataKey="team" width={110} {...AXIS_PROPS} axisLine={false} tick={{ fontSize: 12, fill: CHART_INK.secondary }} />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            content={
              <ChartTooltip
                title={(d) => d.team}
                rows={(d) =>
                  d.completionPct === null
                    ? [{ label: 'Completion', value: `No finished ${unit.one} yet`, muted: true }]
                    : [{ label: `Completion · ${d.latestLabel}`, value: formatPct(d.completionPct) }]
                }
                note={() => 'Click to open the team'}
              />
            }
          />
          {median !== null && <ReferenceLine x={median} stroke={CHART_INK.muted} strokeDasharray="4 4" />}
          <Bar
            dataKey="completionPct"
            radius={[0, 2, 2, 0]}
            cursor="pointer"
            onClick={(d) => navigate(teamPath((d.payload ?? d).teamId))}
            background={{ fill: 'rgba(255,255,255,0.025)' }}
            {...CHART_ANIMATION}
          >
            {data.map((d) => (
              <Cell
                key={d.teamId}
                fill={completionRateTone(d.completionPct) === 'bad' ? STATUS.critical : NEUTRAL_BAR}
                fillOpacity={completionRateTone(d.completionPct) === 'bad' ? 0.9 : 0.55}
              />
            ))}
            <LabelList
              dataKey="completionPct"
              position="right"
              content={({ x, y, width, height, value }) => (
                <text x={x + (width || 0) + 6} y={y + height / 2} dominantBaseline="central" fontSize={11} fill={value === null ? CHART_INK.muted : CHART_INK.label}>
                  {value === null ? 'no data' : formatPct(value)}
                </text>
              )}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
