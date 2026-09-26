import { useEffect } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import Notice from '../components/ui/Notice';
import { BTN_SECONDARY, CARD_PAD } from '../lib/uiClasses';
import { providerLabel } from '../lib/integrationProviders';
import { plural } from '../lib/format';
import FileDropzone from '../components/import/FileDropzone';
import ImportSteps from '../components/import/ImportSteps';
import MappingMethodChooser from '../components/import/MappingMethodChooser';
import ColumnMappingStep from '../components/import/ColumnMappingStep';
import ValueMappingStep from '../components/import/ValueMappingStep';
import ImportTeamsPanel from '../components/import/ImportTeamsPanel';
import ImportSummary from '../components/import/ImportSummary';
import ClearDataPanel from '../components/layout/ClearDataPanel';
import { STEP, STEP_INDEX, useImportFlow } from '../components/import/useImportFlow';

// Teams that sync from a tracker still accept CSV imports; say so up front.
function SyncedTeamsNote({ teams, className = '' }) {
  if (teams.length === 0) return null;
  const byProvider = new Map();
  for (const t of teams) byProvider.set(providerLabel(t.syncProvider), [...(byProvider.get(providerLabel(t.syncProvider)) || []), t.name]);
  return (
    <Notice tone="info" icon={RefreshCw} className={className}>
      {[...byProvider].map(([provider, names]) => (
        <p key={provider}>
          {names.join(', ')} {names.length === 1 ? 'syncs' : 'sync'} from {provider}. CSV rows for {names.length === 1 ? 'it' : 'them'} are merged
          with the synced data.
        </p>
      ))}
    </Notice>
  );
}

export default function UploadPage() {
  const flow = useImportFlow();
  const { step, file, columns, values } = flow;

  // Each step replaces most of the page; start it at the top rather than
  // wherever the previous step's button left the scroll position.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [step]);

  const teamsPanel = (
    <ImportTeamsPanel teams={flow.teamsInFile} setups={flow.teamSetups} onChange={flow.setTeamSetup} teamListUnavailable={flow.teamListUnavailable} />
  );

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        title="Import sprint data"
        description="Bring in a CSV export from Jira, Linear or anything similar. Re-importing a file updates tickets in place, so it never duplicates them."
      />
      <ImportSteps current={STEP_INDEX[step]} />

      {step === STEP.UPLOAD && (
        <>
          <SyncedTeamsNote teams={flow.existingTeams.filter((t) => t.syncProvider)} />
          <FileDropzone onFile={flow.handleFile} error={flow.fileError} parsing={flow.parsing} />
        </>
      )}

      {step === STEP.CHOOSE && (
        <MappingMethodChooser
          fileName={file.name}
          headerCount={file.headers.length}
          rowCount={file.rows.length}
          malformedRowCount={file.malformedRows}
          onAuto={flow.chooseAuto}
          onManual={flow.chooseManual}
          onBack={flow.reset}
        />
      )}

      {step === STEP.INFERRING && (
        <div className={`${CARD_PAD} animate-rise`} aria-live="polite">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-white">
            <Loader2 className="h-4 w-4 animate-spin" />
            Asking AI to confirm the mapping…
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
            AI is reading your {plural(file.headers.length, 'header')} and a few sample rows to confirm or correct the automatic column
            matches. You'll review the result before anything is imported.
          </p>
          <div className="mt-5 flex justify-end">
            <button className={BTN_SECONDARY} onClick={flow.cancelInference}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === STEP.COLUMNS && (
        <ColumnMappingStep
          headers={file.headers}
          columnMap={columns.columnMap}
          sources={columns.sources}
          confidence={columns.confidence}
          explanations={columns.explanations}
          tier={columns.tier}
          aiError={columns.aiError}
          onChange={flow.setColumn}
          onNext={flow.goToValues}
          onBack={() => flow.setStep(STEP.CHOOSE)}
          sprintTypes={flow.sprintTypesInFile}
          teamsPanel={teamsPanel}
          teamsReady={flow.teamsReady}
        />
      )}

      {step === STEP.INFERRING_VALUES && (
        <div className={`${CARD_PAD} animate-rise`} aria-live="polite">
          <div className="flex items-center gap-2 text-[15px] font-semibold text-white">
            <Loader2 className="h-4 w-4 animate-spin" />
            Asking AI to confirm what the values mean…
          </div>
          <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">
            AI is checking each status and type value against your data before suggesting what it means.
          </p>
          <div className="mt-5 flex justify-end">
            <button className={BTN_SECONDARY} onClick={flow.cancelInference}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {step === STEP.VALUES && (
        <ValueMappingStep
          statusValues={flow.statusValues}
          typeValues={flow.typeValues}
          statusMap={values.statusMap}
          typeMap={values.typeMap}
          statusConfidence={values.statusConfidence}
          typeConfidence={values.typeConfidence}
          statusExplanations={values.statusExplanations}
          typeExplanations={values.typeExplanations}
          tier={values.tier}
          aiError={values.aiError}
          onStatusChange={flow.setStatusValue}
          onTypeChange={flow.setTypeValue}
          onBack={() => flow.setStep(STEP.COLUMNS)}
          onImport={flow.runImport}
          importing={flow.importing}
          importError={flow.importError}
          syncedNote={<SyncedTeamsNote teams={flow.syncedTeamsInFile} />}
        />
      )}

      {step === STEP.DONE && flow.result && <ImportSummary result={flow.result} onUploadAnother={flow.reset} />}

      {step === STEP.UPLOAD && (
        <div className="pt-10">
          <ClearDataPanel teamCount={flow.existingTeams.length} />
        </div>
      )}
    </div>
  );
}
