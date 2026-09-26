import { TICKET_STATUS_COLORS, TYPE_COLORS, GOAL_COLORS, SEVERITY_COLORS } from './chartColors';

// Badge colors derive from the chart palette (chartColors.js), so a "done"
// badge, a done bar segment and a "good" stat dot are the same green, and a
// "bug" badge matches the bug series in the composition chart. Low-key: subtle
// tint + colored text + thin ring, never a solid pill.
export function tintStyle(hex) {
  return {
    color: hex,
    backgroundColor: `${hex}1a`, // ~10% alpha
    boxShadow: `inset 0 0 0 1px ${hex}40`, // ~25% alpha ring
  };
}

// Unknown / not-assessed values.
export const NEUTRAL_BADGE_CLASSES = 'bg-white/5 text-zinc-400 ring-1 ring-inset ring-white/10';

export const STATUS_LABELS = {
  done: 'Done',
  carried_over: 'Carried over',
  dropped: 'Dropped',
};

// Sprint goal assessment. A null goal_met ("not assessed") uses the neutral style.
export const GOAL_STATUS_VALUES = ['met', 'partially_met', 'not_met'];

export const GOAL_LABELS = {
  met: 'Met',
  partially_met: 'Partially met',
  not_met: 'Not met',
};

export const TYPE_LABELS = {
  feature: 'Feature',
  bug: 'Bug',
  tech_debt: 'Tech debt',
  other: 'Other',
};

export const SEVERITY_LABELS = {
  critical: 'Critical',
  warning: 'Warning',
};

// Where a ticket's data came from. Neutral styling on purpose: sources are
// provenance, not a signal, and the categorical colors already mean "type".
export const SOURCE_LABELS = {
  csv: 'CSV',
  linear: 'Linear',
  azure_devops: 'Azure DevOps',
};

export const BADGE_COLORS = {
  status: TICKET_STATUS_COLORS,
  type: TYPE_COLORS,
  goal: GOAL_COLORS,
  severity: SEVERITY_COLORS,
};
