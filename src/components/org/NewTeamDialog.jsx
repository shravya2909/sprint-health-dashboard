import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { createTeam } from '../../lib/api';
import { emptyTeamSetup, isValidCadence, MAX_CADENCE_DAYS, MIN_CADENCE_DAYS, teamSetupError } from '../../lib/teamSetup';
import { teamSettingsPath } from '../../lib/paths';
import { BTN_PRIMARY, BTN_SECONDARY, FIELD_LABEL, INPUT } from '../../lib/uiClasses';
import Dialog from '../ui/Dialog';
import Segmented from '../ui/Segmented';
import { ErrorNotice } from '../ui/Notice';

const MAX_NAME_LENGTH = 100; // matches server/lib/teamSettings.js

// Creates an empty team, then opens its settings to connect Linear or Azure
// DevOps. Without this, a team that only syncs (never imports a CSV) had no
// way to exist, because integrations attach to an existing team.
export default function NewTeamDialog({ open, onClose }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [setup, setSetup] = useState({ ...emptyTeamSetup(), sprintType: 'scrum' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const trimmed = name.trim();
  const valid = trimmed.length > 0 && trimmed.length <= MAX_NAME_LENGTH && !teamSetupError(setup);
  const kanban = setup.sprintType === 'kanban';

  function close() {
    if (busy) return;
    setName('');
    setSetup({ ...emptyTeamSetup(), sprintType: 'scrum' });
    setError(null);
    onClose();
  }

  async function submit(e) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true);
    setError(null);
    try {
      const team = await createTeam({ name: trimmed, sprintType: setup.sprintType, sprintCadenceDays: Number(setup.cadence) });
      setBusy(false);
      close();
      navigate(teamSettingsPath(team.id));
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="New team"
      description="Create a team to sync from Linear or Azure DevOps. (Teams in a CSV import are created automatically.)"
    >
      <form onSubmit={submit} className="space-y-4 pb-5">
        <label className="block">
          <span className={FIELD_LABEL}>Name</span>
          <input
            data-autofocus
            value={name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Payments"
            className={`${INPUT} mt-1.5`}
          />
        </label>
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <span className={FIELD_LABEL}>Way of working</span>
            <Segmented
              className="mt-1.5"
              label="Way of working"
              value={setup.sprintType}
              onChange={(sprintType) => setSetup((s) => ({ ...s, sprintType }))}
              options={[
                { value: 'scrum', label: 'Scrum' },
                { value: 'kanban', label: 'Kanban' },
              ]}
            />
          </div>
          <label className="block">
            <span className={FIELD_LABEL}>{kanban ? 'Period length' : 'Sprint length'}</span>
            <span className="mt-1.5 flex items-center gap-2 text-sm text-zinc-500">
              <input
                type="number"
                min={MIN_CADENCE_DAYS}
                max={MAX_CADENCE_DAYS}
                value={setup.cadence}
                onChange={(e) => setSetup((s) => ({ ...s, cadence: e.target.value }))}
                aria-invalid={!isValidCadence(setup.cadence) || undefined}
                className={`${INPUT} w-20 ${isValidCadence(setup.cadence) ? '' : 'border-rose-500/50'}`}
              />
              days
            </span>
          </label>
        </div>
        <p className="text-xs leading-relaxed text-zinc-500">
          {kanban
            ? 'Kanban teams are reported in fixed-length periods, grouping work by the day it finished.'
            : 'Scrum teams are reported per sprint. A synced team follows its tracker: cycles or iterations make it scrum, none makes it kanban.'}
        </p>
        <ErrorNotice error={error} prefix="Couldn't create the team." />
        <div className="flex justify-end gap-2 border-t border-white/10 pt-4">
          <button type="button" className={BTN_SECONDARY} onClick={close} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className={BTN_PRIMARY} disabled={!valid || busy}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Create and connect
          </button>
        </div>
      </form>
    </Dialog>
  );
}
