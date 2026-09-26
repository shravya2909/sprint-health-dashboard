// Scrum teams work in sprints; kanban teams in fixed-length periods. Use these
// for any user-facing label that names the unit, so kanban teams never see
// "sprint" wording.
export function sprintUnit(sprintType) {
  const kanban = sprintType === 'kanban';
  return {
    one: kanban ? 'period' : 'sprint',
    many: kanban ? 'periods' : 'sprints',
    One: kanban ? 'Period' : 'Sprint',
    Many: kanban ? 'Periods' : 'Sprints',
  };
}

// "1 sprint", "6 periods".
export const countOf = (n, unit) => `${n} ${n === 1 ? unit.one : unit.many}`;

export const SPRINT_TYPE_LABELS = { scrum: 'Scrum', kanban: 'Kanban' };

// Kanban reporting periods are stored as sprints named 'YYYY-MM-DD – YYYY-MM-DD'
// (server/lib/periods.js), whether they came from a CSV import or a sync.
const PERIOD_NAME_RE = /^(\d{4})-(\d{2})-(\d{2}) – (\d{4})-(\d{2})-(\d{2})$/;

const monthDay = (y, m, d) =>
  new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

// 'YYYY-MM-DD' pair -> "Sep 1–14", "Aug 25 – Sep 7", "Dec 29, 2025 – Jan 11, 2026".
// The year is shown only when it isn't the current one or the range spans two.
export function formatDateRange(startYmd, endYmd, currentYear = new Date().getFullYear()) {
  const [y1, m1, d1] = startYmd.split('-').map(Number);
  const [y2, m2, d2] = endYmd.split('-').map(Number);
  if (y1 !== y2) return `${monthDay(y1, m1, d1)}, ${y1} – ${monthDay(y2, m2, d2)}, ${y2}`;
  const year = y1 === currentYear ? '' : `, ${y1}`;
  if (m1 === m2) return `${monthDay(y1, m1, d1)}–${d2}${year}`;
  return `${monthDay(y1, m1, d1)} – ${monthDay(y2, m2, d2)}${year}`;
}


// Display text for a sprint or period name: periods become a short date range
// ("Sep 1–14"); real sprint names ("Sprint 24") are shown as-is.
export function sprintLabel(name) {
  const m = typeof name === 'string' ? PERIOD_NAME_RE.exec(name) : null;
  if (!m) return name;
  return formatDateRange(`${m[1]}-${m[2]}-${m[3]}`, `${m[4]}-${m[5]}-${m[6]}`);
}

// Standalone title that names the unit: "Period: Sep 1–14" for kanban,
// the sprint's own name ("Sprint 24") for scrum.
export function sprintTitle(name, sprintType) {
  return sprintType === 'kanban' ? `Period: ${sprintLabel(name)}` : sprintLabel(name);
}

// Unit for views spanning several teams: "sprint" when every team is scrum,
// "period" when every team is kanban, and the neutral "cycle" for a mix.
export function cycleUnit(sprintTypes) {
  const types = new Set(sprintTypes);
  if (types.size <= 1) return sprintUnit([...types][0]);
  return { one: 'cycle', many: 'cycles', One: 'Cycle', Many: 'Cycles' };
}

// Window choices for the People views ("last N sprints").
export const PEOPLE_WINDOW_OPTIONS = ['3', '6', '12'];
