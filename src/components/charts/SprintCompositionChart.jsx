import { useState } from 'react';
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from 'recharts';
import ChartFrame from './ChartFrame';
import ChartTooltip from './ChartTooltip';
import Segmented from '../ui/Segmented';
import { TYPE_COLORS, CHART_INK, AXIS_PROPS, CHART_ANIMATION } from '../../lib/chartColors';
import { TYPE_LABELS } from '../../lib/badgeStyles';
import { sprintLabel, sprintUnit } from '../../lib/units';
import { formatPct, formatPoints } from '../../lib/format';

const TYPES = ['feature', 'bug', 'tech_debt', 'other']; // fixed order = fixed colors

// Points per sprint by ticket type. "Share" normalizes every sprint to 100%,
// which is what shows a drift toward bugs or tech debt even when sprint sizes
// vary — the question this chart exists to answer.
export default function SprintCompositionChart({ sprints, sprintType, onSelect }) {
  const unit = sprintUnit(sprintType);
  const [mode, setMode] = useState('points');
  const share = mode === 'share';

  const data = sprints
    .filter((s) => !s.upcoming)
    .map((s) => {
      const row = { sprintId: s.sprintId, sprint: s.sprint, inProgress: s.inProgress, total: s.committed, raw: s.byType };
      for (const t of TYPES) row[t] = share ? (s.committed > 0 ? (s.byType[t] / s.committed) * 100 : 0) : s.byType[t];
      return row;
    });

  return (
    <ChartFrame
      title={`${unit.One} composition`}
      description={share ? `Share of each ${unit.one}'s points by ticket type.` : `Story points per ${unit.one} by ticket type.`}
      legend={TYPES.map((t) => ({ label: TYPE_LABELS[t], color: TYPE_COLORS[t] }))}
      controls={
        <Segmented
          size="sm"
          label="Composition scale"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'points', label: 'Points' },
            { value: 'share', label: 'Share' },
          ]}
        />
      }
    >
      <ResponsiveContainer width="100%" height={260}>
        <BarChart data={data} margin={{ top: 8, right: 4, left: -8, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke={CHART_INK.gridline} />
          <XAxis dataKey="sprint" {...AXIS_PROPS} tickFormatter={sprintLabel} interval="preserveStartEnd" minTickGap={12} />
          <YAxis
            {...AXIS_PROPS}
            axisLine={false}
            width={40}
            domain={share ? [0, 100] : [0, 'auto']}
            ticks={share ? [0, 25, 50, 75, 100] : undefined}
            tickFormatter={share ? (v) => `${v}%` : undefined}
            allowDecimals={false}
          />
          <Tooltip
            cursor={{ fill: 'rgba(255,255,255,0.04)' }}
            content={
              <ChartTooltip
                title={(d) => `${sprintLabel(d.sprint)} · ${formatPoints(d.total)}`}
                rows={(d) =>
                  [...TYPES].reverse().map((t) => ({
                    label: TYPE_LABELS[t],
                    color: TYPE_COLORS[t],
                    value: `${formatPoints(d.raw[t])} · ${formatPct(d.total > 0 ? (d.raw[t] / d.total) * 100 : null)}`,
                    muted: d.raw[t] === 0,
                  }))
                }
                note={(d) => (d.inProgress ? 'In progress — numbers are partial.' : null)}
              />
            }
          />
          {TYPES.map((type, i) => (
            <Bar
              key={type}
              dataKey={type}
              name={TYPE_LABELS[type]}
              stackId="composition"
              fill={TYPE_COLORS[type]}
              radius={i === TYPES.length - 1 ? [2, 2, 0, 0] : 0}
              onClick={onSelect ? (d) => onSelect(d.payload ?? d) : undefined}
              cursor={onSelect ? 'pointer' : undefined}
              {...CHART_ANIMATION}
            >
              {data.map((d) => (
                <Cell key={d.sprintId} fillOpacity={d.inProgress ? 0.45 : 1} />
              ))}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
