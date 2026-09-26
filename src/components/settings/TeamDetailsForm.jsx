import { useState } from 'react';
import { CheckCircle2, ChevronDown, Loader2 } from 'lucide-react';
import { updateTeam } from '../../lib/api';
import { providerLabel } from '../../lib/integrationProviders';
import { SettingsSection } from './formParts';
import Notice, { ErrorNotice } from '../ui/Notice';
import { BTN_PRIMARY, FIELD_LABEL, INPUT, SELECT } from '../../lib/uiClasses';

const MAX_NAME_LENGTH = 100; // matches server/lib/teamSettings.js

// What a save did to the team's reporting periods, from PATCH /api/teams/:id.
function rebuildMessage(periods) {
  if (!periods) return null;
  const parts = [`Grouped tickets into ${periods.periodCount} period${periods.periodCount === 1 ? '' : 's'} by completion date`];
  if (periods.removedDuplicateCount > 0) {
    parts.push(`${periods.removedDuplicateCount} older cop${periods.removedDuplicateCount === 1 ? 'y' : 'ies'} of carried-over tickets merged`);
  }
  if (periods.undatedCount > 0) {
    parts.push(`${periods.undatedCount} ticket${periods.undatedCount === 1 ? '' : 's'} without a completion date left where ${periods.undatedCount === 1 ? 'it was' : 'they were'}`);
  }
  return `${parts.join('; ')}.`;
}

// Team settings → name, way of working (scrum/kanban) and sprint/period length.
// A team syncing from an issue tracker has the last two managed by the sync.
// rebuild: the last save's period rebuild result (kept by the parent, since
// this form remounts with fresh values after a save).
export default function TeamDetailsForm({ team, justSaved = false, rebuild = null, onSaved }) {
  const [name, setName] = useState(team.name);
  const [sprintType, setSprintType] = useState(team.sprintType);
  const [cadence, setCadence] = useState(String(team.sprintCadenceDays));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  const synced = Boolean(team.syncProvider);
  const typeLocked = synced;
  const cadenceLocked = synced && team.sprintType === 'kanban';
  const cadenceNum = Number(cadence);
  const cadenceValid = Number.isInteger(cadenceNum) && cadenceNum >= 1 && cadenceNum <= 90;
  const trimmedName = name.trim();
  const nameValid = trimmedName.length > 0 && trimmedName.length <= MAX_NAME_LENGTH;
  const dirty = trimmedName !== team.name || sprintType !== team.sprintType || cadenceNum !== team.sprintCadenceDays;

  // Mirrors needsPeriodRebuild on the server (never for synced teams).
  const willRebuild =
    !synced &&
    sprintType === 'kanban' &&
    (team.sprintType !== 'kanban' || (cadenceValid && cadenceNum !== team.sprintCadenceDays));
  const toScrum = team.sprintType === 'kanban' && sprintType === 'scrum';

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const patch = {};
      if (trimmedName !== team.name) patch.name = trimmedName;
      if (sprintType !== team.sprintType) patch.sprintType = sprintType;
      if (cadenceNum !== team.sprintCadenceDays) patch.sprintCadenceDays = cadenceNum;
      const result = await updateTeam(team.id, patch);
      onSaved?.(result);
    } catch (err) {
      setError(err);
    } finally {
      setSaving(false);
    }
  }

  const lengthLabel = sprintType === 'kanban' ? 'Period length (days)' : 'Sprint length (days)';
  const savedNote = rebuildMessage(rebuild);

  return (
    <SettingsSection id="team-details-heading" title="Team details">
      <form onSubmit={save} className="mt-3">
        <div>
          <label className={FIELD_LABEL} htmlFor="team-name">
            Name
          </label>
          <input
            id="team-name"
            type="text"
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            disabled={saving}
            className={`${INPUT} mt-1.5`}
          />
          {!nameValid && <p className="mt-2 text-xs text-rose-400">Name can't be empty.</p>}
          {synced && trimmedName !== team.name && (
            <p className="mt-2 text-xs text-zinc-500">
              Only the name shown here changes; the {providerLabel(team.syncProvider)} sync keeps working.
            </p>
          )}
        </div>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={FIELD_LABEL} htmlFor="team-sprint-type">
              Way of working
            </label>
            <div className="relative mt-1.5">
              <select
                id="team-sprint-type"
                value={sprintType}
                onChange={(e) => setSprintType(e.target.value)}
                disabled={typeLocked || saving}
                className={SELECT}
              >
                <option value="scrum">Scrum (sprints)</option>
                <option value="kanban">Kanban (periods)</option>
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
            </div>
          </div>
          <div>
            <label className={FIELD_LABEL} htmlFor="team-cadence">
              {lengthLabel}
            </label>
            <input
              id="team-cadence"
              type="number"
              min={1}
              max={90}
              step={1}
              value={cadence}
              onChange={(e) => setCadence(e.target.value)}
              disabled={cadenceLocked || saving}
              className={`${INPUT} mt-1.5`}
            />
          </div>
        </div>
        {synced && (
          <p className="mt-2 text-xs text-zinc-500">
            {cadenceLocked
              ? `Way of working and period length are managed by the ${providerLabel(team.syncProvider)} sync. Disconnect it below to change them.`
              : `The way of working is set by the ${providerLabel(team.syncProvider)} sync (it follows whether the team uses cycles/iterations).`}
          </p>
        )}
        {!cadenceValid && <p className="mt-2 text-xs text-rose-400">Length must be a whole number of days from 1 to 90.</p>}
        {willRebuild && (
          <Notice tone="warning" className="mt-3 text-xs">
            <span>
              {team.sprintType === 'kanban'
                ? `Saving regroups every ticket into ${cadenceNum}-day periods by completion date.`
                : `Saving replaces this team's sprints with ${cadenceNum}-day reporting periods, grouping tickets by completion date.`}{' '}
              A ticket that appears in several {team.sprintType === 'kanban' ? 'periods' : 'sprints'} is kept once, where it
              finished. {team.sprintType === 'kanban' ? 'Periods' : 'Sprints'} left empty are removed, with their goals and
              AI summaries. Tickets without a completion date stay where they are.
            </span>
          </Notice>
        )}
        {toScrum && (
          <p className="mt-3 text-xs text-zinc-500">
            Existing periods stay as they are and show up as sprints. Future imports need a Sprint column.
          </p>
        )}
        <ErrorNotice error={error} prefix="Couldn't save." />
        <div className="mt-4 flex items-center justify-end gap-3">
          {justSaved && !dirty && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" /> Saved{savedNote ? `. ${savedNote}` : ''}
            </span>
          )}
          <button type="submit" className={BTN_PRIMARY} disabled={!dirty || !cadenceValid || !nameValid || saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </form>
    </SettingsSection>
  );
}
