import { SprintTypeBadge } from '../ui/Badge';
import { INPUT } from '../../lib/uiClasses';
import { emptyTeamSetup, isValidCadence, MIN_CADENCE_DAYS, MAX_CADENCE_DAYS } from '../../lib/teamSetup';

const TYPE_OPTIONS = [
  { value: 'scrum', label: 'Scrum', hint: 'Sprints from the CSV' },
  { value: 'kanban', label: 'Kanban', hint: 'Periods by completion date' },
];

function TypeChoice({ teamName, value, onChange }) {
  return (
    <div role="radiogroup" aria-label={`Way of working for ${teamName}`} className="inline-flex rounded border border-white/15">
      {TYPE_OPTIONS.map((opt, i) => {
        const selected = value === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            title={opt.hint}
            onClick={() => onChange(opt.value)}
            className={`px-3 py-1.5 text-sm font-medium transition-colors ${i > 0 ? 'border-l border-white/15' : ''} ${
              selected ? 'bg-white text-black' : 'text-zinc-300 hover:bg-white/5'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

function NewTeamRow({ name, setup, onChange }) {
  const kanban = setup.sprintType === 'kanban';
  const cadenceInvalid = setup.sprintType && !isValidCadence(setup.cadence);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <span className="text-sm font-medium text-white">{name}</span>
        <span className="ml-2 text-xs text-zinc-500">New team</span>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <TypeChoice teamName={name} value={setup.sprintType} onChange={(sprintType) => onChange({ ...setup, sprintType })} />
        {setup.sprintType && (
          <label className="flex items-center gap-2 whitespace-nowrap text-xs text-zinc-500">
            {kanban ? 'Period length' : 'Sprint length'}
            <input
              type="number"
              min={MIN_CADENCE_DAYS}
              max={MAX_CADENCE_DAYS}
              step={1}
              value={setup.cadence}
              onChange={(e) => onChange({ ...setup, cadence: e.target.value })}
              aria-invalid={cadenceInvalid || undefined}
              className={`${INPUT} w-20 ${cadenceInvalid ? 'border-rose-500/60' : ''}`}
            />
            days
          </label>
        )}
      </div>
    </div>
  );
}

// "Teams in this file" on the column-mapping step. Existing teams show their
// way of working; each new team must pick Scrum or Kanban before continuing.
//
// teams: [{ name, existing: team | null }]
// setups: { [name]: { sprintType, cadence } } for new teams
export default function ImportTeamsPanel({ teams, setups, onChange, teamListUnavailable = false }) {
  if (teams.length === 0) return null;
  const newCount = teams.filter((t) => !t.existing).length;

  return (
    <section className="mt-5" aria-labelledby="import-teams-heading">
      <h3 id="import-teams-heading" className="text-sm font-semibold text-white">
        Teams in this file
      </h3>
      <p className="mt-1 text-sm text-zinc-500">
        {newCount > 0
          ? `Choose how ${newCount === 1 ? 'the new team works' : `each of the ${newCount} new teams works`}. Scrum teams need a Sprint column; kanban teams are grouped into fixed-length periods by Date Completed, so they don't.`
          : 'Every team already exists; their tickets are grouped the way each team works.'}
      </p>
      {teamListUnavailable && (
        <p className="mt-1 text-xs text-amber-400">
          Couldn't load existing teams, so every team is shown as new. Settings for teams that already exist are ignored.
        </p>
      )}
      <div className="mt-3 max-h-80 divide-y divide-white/10 overflow-y-auto rounded border border-white/10">
        {teams.map(({ name, existing }) =>
          existing ? (
            <div key={name} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm font-medium text-white">{name}</span>
              <span className="flex items-center gap-2 text-xs text-zinc-500">
                {existing.sprintType === 'kanban'
                  ? `${existing.sprintCadenceDays}-day periods`
                  : `${existing.sprintCadenceDays}-day sprints`}
                <SprintTypeBadge sprintType={existing.sprintType} cadenceDays={existing.sprintCadenceDays} />
              </span>
            </div>
          ) : (
            <NewTeamRow
              key={name}
              name={name}
              setup={setups[name] || emptyTeamSetup()}
              onChange={(setup) => onChange(name, setup)}
            />
          )
        )}
      </div>
    </section>
  );
}
