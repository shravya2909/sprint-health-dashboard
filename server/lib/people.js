// Per-person workload stats over a team's recent sprints. Pure functions over
// plain data, so they can be unit-tested without a database (see
// people.test.js). This is a workload/distribution view: results are sorted
// by name, never by output.

import { TICKET_TYPES, sortSprintsChronologically, todayYmd } from './stats.js';

export const DEFAULT_PEOPLE_WINDOW = 6;
export const MIN_PEOPLE_WINDOW = 1;
export const MAX_PEOPLE_WINDOW = 24;

// Parses ?sprints=. Returns the default when absent, or null when invalid.
export function parsePeopleWindow(raw) {
  if (raw === undefined || raw === '') return DEFAULT_PEOPLE_WINDOW;
  if (!/^\d+$/.test(String(raw))) return null;
  const n = Number(raw);
  return n >= MIN_PEOPLE_WINDOW && n <= MAX_PEOPLE_WINDOW ? n : null;
}

// The team's most recent `window` sprints that have started, oldest first.
// Upcoming sprints (e.g. Linear's pre-created cycles) hold no work yet and
// would otherwise push real history out of the window.
export function recentSprints(sprints, window, today = todayYmd()) {
  const started = sprints.filter((s) => !(s.startDate && s.startDate > today));
  return sortSprintsChronologically(started).slice(-window);
}

// Blank / whitespace-only assignees are "unassigned" and excluded.
export function normalizeAssignee(raw) {
  const name = typeof raw === 'string' ? raw.trim() : '';
  return name || null;
}

const nameCollator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });

function emptyPerson(name, sprints) {
  return {
    name,
    ticketCount: 0,
    assignedPoints: 0,
    completedPoints: 0,
    carriedOverCount: 0,
    droppedCount: 0,
    completedByType: Object.fromEntries(TICKET_TYPES.map((t) => [t, 0])),
    // One entry per sprint in the window, so charts line up across people.
    history: sprints.map((s) => ({ sprintId: s.id, sprint: s.name, assigned: 0, completed: 0, ticketCount: 0 })),
    tickets: [],
  };
}

function finalizePerson(p, windowSize) {
  const activeSprints = p.history.filter((h) => h.ticketCount > 0).length;
  const typeBreakdown = TICKET_TYPES.map((type) => ({
    type,
    points: p.completedByType[type],
    pct: p.completedPoints > 0 ? (p.completedByType[type] / p.completedPoints) * 100 : null,
  }));
  return {
    name: p.name,
    window: windowSize,
    activeSprints,
    ticketCount: p.ticketCount,
    assignedPoints: p.assignedPoints,
    completedPoints: p.completedPoints,
    // Averaged over the sprints they had tickets in, so someone who joined
    // two sprints ago isn't shown at a third of their real pace.
    avgCompletedPerSprint: activeSprints > 0 ? p.completedPoints / activeSprints : 0,
    carriedOverCount: p.carriedOverCount,
    droppedCount: p.droppedCount,
    // "Carryover attributed" = assigned tickets that ended carried over or dropped.
    carryoverCount: p.carriedOverCount + p.droppedCount,
    typeBreakdown,
    history: p.history,
    tickets: p.tickets,
  };
}

// sprints: the team's sprints [{ id, name, startDate? }] (any order).
// tickets: tickets in those sprints, as { sprintId, ticket_id, story_points,
//          status, type, assignee, ... } — tickets outside the window are ignored.
// Returns { window, sprints: [{ sprintId, sprint }], people: [...] } with
// people sorted by name. Each person includes their ticket list, oldest
// sprint first.
export function computePeopleStats(sprints, tickets, { window = DEFAULT_PEOPLE_WINDOW } = {}) {
  const inWindow = recentSprints(sprints, window);
  const sprintIndex = new Map(inWindow.map((s, i) => [s.id, i]));
  const byName = new Map();

  for (const t of tickets) {
    const idx = sprintIndex.get(t.sprintId);
    const name = normalizeAssignee(t.assignee);
    if (idx === undefined || !name) continue;

    if (!byName.has(name)) byName.set(name, emptyPerson(name, inWindow));
    const p = byName.get(name);
    const points = Number(t.story_points) || 0;
    const h = p.history[idx];

    p.ticketCount++;
    p.assignedPoints += points;
    h.assigned += points;
    h.ticketCount++;
    if (t.status === 'done') {
      p.completedPoints += points;
      h.completed += points;
      const typeKey = p.completedByType[t.type] !== undefined ? t.type : 'other';
      p.completedByType[typeKey] += points;
    } else if (t.status === 'carried_over') {
      p.carriedOverCount++;
    } else if (t.status === 'dropped') {
      p.droppedCount++;
    }
    p.tickets.push({ ...t, sprint: inWindow[idx].name, sprintOrder: idx });
  }

  const people = [...byName.values()]
    .map((p) => {
      p.tickets.sort((a, b) => a.sprintOrder - b.sprintOrder || nameCollator.compare(a.ticket_id, b.ticket_id));
      return finalizePerson(p, inWindow.length);
    })
    .sort((a, b) => nameCollator.compare(a.name, b.name));

  return {
    window: inWindow.length,
    sprints: inWindow.map((s) => ({ sprintId: s.id, sprint: s.name })),
    people,
  };
}

// Summary row for the people list: drops the per-ticket detail.
export function toPersonSummary(person) {
  const summary = { ...person };
  delete summary.tickets;
  return summary;
}

// Detail view: the summary plus every ticket and the carried-over/dropped subset.
export function toPersonDetail(person) {
  const tickets = person.tickets.map((t) => {
    const copy = { ...t };
    delete copy.sprintOrder; // internal sort key
    return copy;
  });
  return {
    ...person,
    tickets,
    carryoverTickets: tickets.filter((t) => t.status === 'carried_over' || t.status === 'dropped'),
  };
}
