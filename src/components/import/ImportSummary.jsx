import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import PreviewTable from './PreviewTable';
import Notice from '../ui/Notice';
import { SprintTypeBadge } from '../ui/Badge';
import { BTN_PRIMARY, BTN_SECONDARY, CARD, EYEBROW } from '../../lib/uiClasses';
import { plural } from '../../lib/format';
import { ORG_PATH, teamPath } from '../../lib/paths';

// Step 4: what the import did. result: POST /api/import response.
export default function ImportSummary({ result, onUploadAnother }) {
  const { importedCount, inserted, updated, unchanged, skippedRows, skippedNoDateRows = 0, newTeams = [], teamCount, sprintCount, previewRows, alerts } = result;
  const skippedOther = skippedRows - skippedNoDateRows;
  const nothingChanged = inserted === 0 && updated === 0;
  const firstTeamId = previewRows.find((r) => r.teamId)?.teamId;
  const counts = [
    { label: 'New', value: inserted },
    { label: 'Updated', value: updated },
    { label: 'Unchanged', value: unchanged },
    { label: 'Skipped', value: skippedRows },
  ];

  return (
    <div className="space-y-5">
      <section className={`${CARD} p-5 sm:p-6 animate-rise`}>
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-emerald-500/25 bg-emerald-500/10 animate-pop">
            <CheckCircle2 className="h-4.5 w-4.5 text-emerald-400" aria-hidden="true" />
          </span>
          <div>
            <h2 className="text-[15px] font-semibold text-white">{nothingChanged ? 'Already up to date' : 'Import complete'}</h2>
            <p className="mt-0.5 text-sm text-zinc-400">
              {plural(importedCount, 'ticket')} across {plural(teamCount, 'team')} and {plural(sprintCount, 'sprint or period', 'sprints and periods')}.
              {nothingChanged && ' Every row matched what was already stored, so nothing changed.'}
            </p>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-2 gap-4 border-t border-white/5 pt-4 sm:grid-cols-4">
          {counts.map((c, i) => (
            <div key={c.label} className="animate-rise" style={{ '--stagger': i + 1 }}>
              <dt className={EYEBROW}>{c.label}</dt>
              <dd className={`mt-1 text-xl font-semibold tabular ${c.value > 0 ? 'text-white' : 'text-zinc-600'}`}>{c.value.toLocaleString()}</dd>
            </div>
          ))}
        </dl>

        {newTeams.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-zinc-500">
            <span>New teams:</span>
            {newTeams.map((t) => (
              <span key={t.name} className="inline-flex items-center gap-1.5 text-zinc-200">
                {t.name}
                <SprintTypeBadge sprintType={t.sprintType} cadenceDays={t.sprintCadenceDays} />
              </span>
            ))}
          </div>
        )}

        {(skippedOther > 0 || skippedNoDateRows > 0) && (
          <Notice tone="warning" className="mt-4">
            {skippedOther > 0 && `${plural(skippedOther, 'row was', 'rows were')} skipped for a missing team, sprint or ticket ID. `}
            {skippedNoDateRows > 0 &&
              `${plural(skippedNoDateRows, 'kanban row')} had no valid completion date, so there was no period to put ${skippedNoDateRows === 1 ? 'it' : 'them'} in.`}
          </Notice>
        )}
        {alerts?.created > 0 && (
          <Notice tone="warning" className="mt-4">
            This import raised {plural(alerts.created, 'new risk signal')}. They're on the overview.
          </Notice>
        )}

        <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-white/5 pt-4">
          <button className={BTN_SECONDARY} onClick={onUploadAnother}>
            Import another file
          </button>
          {newTeams.length === 1 && firstTeamId ? (
            <Link className={BTN_PRIMARY} to={teamPath(firstTeamId)}>
              Open {newTeams[0].name}
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          ) : (
            <Link className={BTN_PRIMARY} to={ORG_PATH}>
              Go to overview
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          )}
        </div>
      </section>

      {previewRows.length > 0 && (
        <section className="space-y-2 animate-rise" style={{ '--stagger': 3 }}>
          <h3 className="text-[13px] font-semibold text-white">
            First {previewRows.length} rows <span className="font-normal text-zinc-600">as stored</span>
          </h3>
          <PreviewTable rows={previewRows} />
        </section>
      )}
    </div>
  );
}
