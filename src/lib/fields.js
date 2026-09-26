// Data model field definitions for a sprint record (one row per ticket).
// `requiredFor` makes a field required only when the file has a team with that
// way of working: scrum tickets are grouped by sprint, kanban tickets into
// reporting periods by completion date.
export const FIELD_DEFS = [
  { key: 'team', label: 'Team', required: true },
  { key: 'sprint', label: 'Sprint', required: false, requiredFor: 'scrum' },
  { key: 'ticket_id', label: 'Ticket ID', required: true },
  { key: 'story_points', label: 'Story Points', required: true },
  { key: 'status', label: 'Status', required: true },
  { key: 'type', label: 'Type', required: true },
  { key: 'assignee', label: 'Assignee', required: false },
  { key: 'date_completed', label: 'Date Completed', required: false, requiredFor: 'kanban' },
];

// sprintTypes: the ways of working ('scrum' | 'kanban') of the teams in the file.
export function isFieldRequired(field, sprintTypes = []) {
  return field.required || (Boolean(field.requiredFor) && sprintTypes.includes(field.requiredFor));
}

export const STATUS_VALUES = ['done', 'carried_over', 'dropped'];
export const TYPE_VALUES = ['feature', 'bug', 'tech_debt', 'other'];

// Plain-language explanations for the mapping screen's info icon — written for
// someone who has never used Jira/Linear and doesn't know sprint terminology.
export const FIELD_EXPLANATIONS = {
  team: 'Team — which group owns this ticket. Each team gets its own dashboard, so tickets from different teams are never mixed together.',
  sprint:
    'Sprint — a fixed block of time (usually 1–4 weeks) a team commits to finishing a set of tickets in. If your team doesn’t use sprints, leave this unmapped; work will be grouped by the date it finished instead.',
  ticket_id: 'Ticket ID — the unique code or number identifying this piece of work, e.g. "PROJ-123". Used to tell tickets apart and to update them instead of duplicating them on re-import.',
  story_points:
    'Story points — a number representing how much effort or complexity a ticket took. Higher usually means harder or more time-consuming. Used to measure how much work a team completes per sprint.',
  status:
    'Status — where this ticket currently stands. We group all the different status names your tool uses into three simple buckets: Done, Carried over (still unfinished), or Dropped (cancelled).',
  type: 'Type — what kind of work this ticket represents: a new Feature, a Bug fix, Tech debt cleanup, or Other. Used to show how a team’s time is split.',
  assignee: 'Assignee — the person responsible for this ticket. Enables the per-person workload view; leave unmapped if you don’t want that view.',
  date_completed:
    'Date completed — the date this ticket was finished. Teams that don’t use sprints ("kanban" teams) are reported in fixed time periods based on this date instead.',
};
