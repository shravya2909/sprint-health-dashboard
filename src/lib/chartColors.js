// Single source of truth for data colors. Charts use these hexes directly;
// badges derive their tint from them (see badgeStyles.js); and the Tailwind
// tone classes in tone.js use the same palette steps (emerald/amber/rose 400),
// so "good", "done" and "met" are the same green everywhere.

// Categorical palette for ticket TYPES (identity). Fixed order, never cycled;
// validated for the dark surface with the dataviz skill's palette checker.
export const CATEGORICAL = {
  blue: '#3987e5',
  orange: '#d95926',
  aqua: '#199e70',
  yellow: '#c98500',
};

// Status palette (state, not identity): Tailwind emerald/amber/rose-400,
// matching the tone classes used for text and stat-card dots.
export const STATUS = {
  good: '#34d399',
  warning: '#fbbf24',
  critical: '#fb7185',
};

// Ticket status -> status palette.
export const TICKET_STATUS_COLORS = {
  done: STATUS.good,
  carried_over: STATUS.warning,
  dropped: STATUS.critical,
};

// Sprint goal assessment -> status palette.
export const GOAL_COLORS = {
  met: STATUS.good,
  partially_met: STATUS.warning,
  not_met: STATUS.critical,
};

// Alert severity -> status palette.
export const SEVERITY_COLORS = {
  critical: STATUS.critical,
  warning: STATUS.warning,
};

export const TYPE_COLORS = {
  feature: CATEGORICAL.blue,
  bug: CATEGORICAL.orange,
  tech_debt: CATEGORICAL.aqua,
  other: CATEGORICAL.yellow,
};

// Vercel-style chart chrome: near-invisible low-opacity white gridlines,
// light text on the dark surface.
export const CHART_INK = {
  primary: '#ffffff',
  label: '#f4f4f5', // tooltip titles
  secondary: '#a1a1aa', // tooltip items, legend text
  muted: '#71717a', // axes
  faint: '#3f3f46', // de-emphasized marks (other teams in a distribution)
  gridline: 'rgba(255, 255, 255, 0.08)',
  baseline: 'rgba(255, 255, 255, 0.15)',
};

export const CHART_SURFACE = '#0a0a0a';

// Committed = quiet grey, completed = near-white. A shortfall is the visible
// gap between them plus a small label; bars never turn red wholesale, so a
// chart with a bad week doesn't read as an emergency.
export const VELOCITY_COLORS = {
  committed: '#3f3f46',
  completed: '#e4e4e7',
  shortfall: STATUS.critical,
};

// Shared axis styling for every Recharts chart.
export const AXIS_PROPS = {
  stroke: CHART_INK.muted,
  tickLine: false,
  tick: { fontSize: 11, fill: CHART_INK.muted },
};

// One entrance animation for every chart.
export const CHART_ANIMATION = { isAnimationActive: true, animationDuration: 650, animationEasing: 'ease-out' };
