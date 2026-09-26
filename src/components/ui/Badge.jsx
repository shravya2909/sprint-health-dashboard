import { RefreshCw } from 'lucide-react';
import {
  BADGE_COLORS,
  NEUTRAL_BADGE_CLASSES,
  SEVERITY_LABELS,
  SOURCE_LABELS,
  STATUS_LABELS,
  TYPE_LABELS,
  tintStyle,
} from '../../lib/badgeStyles';
import { SPRINT_TYPE_LABELS } from '../../lib/units';
import { providerLabel } from '../../lib/integrationProviders';

// The one badge implementation. `hex` (from chartColors.js via badgeStyles)
// gives the tinted look; without it the badge is neutral.
function BaseBadge({ hex, children, title, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[11px] font-medium leading-none ${hex ? '' : NEUTRAL_BADGE_CLASSES} ${className}`}
      style={hex ? tintStyle(hex) : undefined}
      title={title}
    >
      {children}
    </span>
  );
}

export function StatusBadge({ status }) {
  return <BaseBadge hex={BADGE_COLORS.status[status]}>{STATUS_LABELS[status] || status}</BaseBadge>;
}

export function TypeBadge({ type }) {
  return <BaseBadge hex={BADGE_COLORS.type[type]}>{TYPE_LABELS[type] || type}</BaseBadge>;
}

// Alert severity: 'critical' | 'warning'.
export function SeverityBadge({ severity }) {
  return <BaseBadge hex={BADGE_COLORS.severity[severity]}>{SEVERITY_LABELS[severity] || severity}</BaseBadge>;
}

// Ticket data source: 'csv' | 'linear' | 'azure_devops'.
export function SourceBadge({ source }) {
  if (!source) return null;
  return <BaseBadge title={`Imported from ${SOURCE_LABELS[source] || source}`}>{SOURCE_LABELS[source] || source}</BaseBadge>;
}

// Team way of working: 'scrum' | 'kanban'. Neutral: it describes the team, it
// isn't a health signal.
export function SprintTypeBadge({ sprintType, cadenceDays }) {
  if (!sprintType) return null;
  const label = SPRINT_TYPE_LABELS[sprintType] || sprintType;
  const unit = sprintType === 'kanban' ? 'reporting periods' : 'sprints';
  const title = cadenceDays ? `${label} team · ${cadenceDays}-day ${unit}` : `${label} team`;
  return <BaseBadge title={title}>{label}</BaseBadge>;
}

// "Synced from Linear" marker for teams with a connected integration.
export function SyncBadge({ provider }) {
  if (!provider) return null;
  return (
    <BaseBadge title={`Data syncs from ${providerLabel(provider)}`}>
      <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
      {providerLabel(provider)}
    </BaseBadge>
  );
}

// A sprint that isn't finished yet: its numbers are partial and excluded from
// headline stats and trends.
export function PhaseBadge({ sprint }) {
  if (sprint?.inProgress) {
    return (
      <BaseBadge className="bg-white/[0.06] text-zinc-300 ring-1 ring-inset ring-white/15" title="Still running: numbers are partial and not used for trends yet">
        <span className="relative flex h-1.5 w-1.5">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-zinc-300 opacity-60" />
          <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-zinc-200" />
        </span>
        In progress
      </BaseBadge>
    );
  }
  if (sprint?.upcoming) return <BaseBadge title="Hasn't started yet">Upcoming</BaseBadge>;
  return null;
}
