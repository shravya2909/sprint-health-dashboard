import { Sparkles } from 'lucide-react';
import ColumnSelect from './ColumnSelect';
import ConfidenceIndicator from './ConfidenceIndicator';
import InfoTooltip from '../ui/InfoTooltip';
import Notice from '../ui/Notice';
import { FIELD_DEFS, FIELD_EXPLANATIONS, isFieldRequired } from '../../lib/fields';
import { MAPPING_TIER, MATCH_SOURCE, CONFIDENCE } from '../../lib/mapping';
import { BTN_PRIMARY, BTN_SECONDARY, CARD_PAD } from '../../lib/uiClasses';

const SOURCE_LABEL = {
  [MATCH_SOURCE.EXACT]: 'Exact match',
  [MATCH_SOURCE.FUZZY]: 'Similar name',
  [MATCH_SOURCE.AI]: 'AI suggestion',
  [MATCH_SOURCE.MANUAL]: 'Set by you',
  [MATCH_SOURCE.NONE]: 'Not matched',
};

const CONFIDENCE_NOTE = {
  [CONFIDENCE.HIGH]: 'High confidence — the column’s name and values clearly matched.',
  [CONFIDENCE.MEDIUM]: 'Medium confidence — a reasonable guess, worth a quick check.',
  [CONFIDENCE.LOW]: 'Low confidence — this is largely a guess. Please double check it.',
  [CONFIDENCE.MANUAL]: 'You chose this column yourself.',
  [CONFIDENCE.NONE]: 'Nothing in this file matched.',
};

const FIELD_HINT = {
  team: 'Which team owns the ticket',
  sprint: 'Sprint, iteration or cycle name',
  ticket_id: 'Unique key, e.g. PHO-123',
  story_points: 'Numeric estimate',
  status: 'Done, In Progress, Cancelled…',
  type: 'Story, Bug, Task…',
  assignee: 'Enables the People view',
  date_completed: 'Needed for kanban teams',
};

function TierNotice({ tier, aiError }) {
  switch (tier) {
    case MAPPING_TIER.AI:
      return (
        <Notice tone="info" icon={Sparkles}>
          We&rsquo;ve automatically matched your file&rsquo;s columns to what this dashboard needs, using AI. Review the matches below — click the{' '}
          <span className="whitespace-nowrap font-medium text-zinc-200">(i)</span> icon on any field to see why we chose it, or change it yourself
          using the dropdown.
        </Notice>
      );
    case MAPPING_TIER.AI_FAILED:
      return (
        <Notice tone="warning">
          AI matching unavailable{aiError ? ` (${aiError})` : ''} — using automatic best-guess matching instead, please review carefully.
        </Notice>
      );
    default:
      return <Notice tone="info">Pre-filled from header names where they matched. Nothing from this file is sent to AI.</Notice>;
  }
}

// The info icon's popover: what the field means, what it matched and why, and
// what the confidence level means — for someone with no PM background.
function FieldInfo({ field, column, reason, confidenceLevel, showMatch }) {
  return (
    <InfoTooltip label={`About ${field.label}`}>
      <p className="text-zinc-200">{FIELD_EXPLANATIONS[field.key]}</p>
      {showMatch && (
        <div className="mt-2.5 border-t border-white/10 pt-2.5">
          <p>
            <span className="text-zinc-500">Matched to: </span>
            {column ? <code className="text-zinc-200">{column}</code> : <span className="text-zinc-500">nothing in this file</span>}
          </p>
          {reason && <p className="mt-1 text-zinc-400">{reason}</p>}
        </div>
      )}
      <p className="mt-2.5 border-t border-white/10 pt-2.5 text-zinc-400">{CONFIDENCE_NOTE[confidenceLevel] || CONFIDENCE_NOTE[CONFIDENCE.NONE]}</p>
    </InfoTooltip>
  );
}

// Step 2: which CSV column feeds each field. Both flows land here: auto-map
// (name matching, confirmed/corrected by AI) and "map it myself" (name
// matching only).
//
// confidence: { field: CONFIDENCE } and explanations: { field: reason } drive
// the indicator and info icon. sprintTypes: ways of working in the file,
// which decide whether Sprint and/or Date Completed are required. teamsPanel:
// the new-team setup, rendered below.
export default function ColumnMappingStep({
  headers,
  columnMap,
  sources = {},
  confidence = {},
  explanations = {},
  tier,
  aiError,
  onChange,
  onNext,
  onBack,
  sprintTypes = [],
  teamsPanel = null,
  teamsReady = true,
}) {
  const missing = FIELD_DEFS.filter((f) => isFieldRequired(f, sprintTypes) && !columnMap[f.key]);
  const needsLook = FIELD_DEFS.filter(
    (f) => columnMap[f.key] && (confidence[f.key] === CONFIDENCE.MEDIUM || confidence[f.key] === CONFIDENCE.LOW)
  ).length;
  const used = new Set(Object.values(columnMap).filter(Boolean));
  const unused = headers.filter((h) => !used.has(h));
  const aiPowered = tier === MAPPING_TIER.AI;

  return (
    <div className={`${CARD_PAD} space-y-5 animate-rise`}>
      <div>
        <h2 className="text-[15px] font-semibold text-white">Match your columns</h2>
        <p className="mt-1 text-sm text-zinc-500">Tell the dashboard which column holds each piece of information.</p>
      </div>

      <TierNotice tier={tier} aiError={aiError} />

      <div className="divide-y divide-white/[0.06] rounded border border-white/10">
        {FIELD_DEFS.map((field) => {
          const required = isFieldRequired(field, sprintTypes);
          const source = columnMap[field.key] ? sources[field.key] || MATCH_SOURCE.MANUAL : MATCH_SOURCE.NONE;
          const level = confidence[field.key] ?? CONFIDENCE.NONE;
          // An unmatched optional field isn't a problem, so it isn't painted red.
          const showIndicator = source !== MATCH_SOURCE.NONE || required;
          const reason = explanations[field.key];
          return (
            <div key={field.key} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-medium text-zinc-200">
                    {field.label}
                    {required ? <span className="ml-0.5 text-rose-400" aria-label="required">*</span> : <span className="ml-1.5 text-xs font-normal text-zinc-600">optional</span>}
                  </span>
                  <FieldInfo field={field} column={columnMap[field.key]} reason={reason} confidenceLevel={level} showMatch={aiPowered} />
                  {showIndicator && <ConfidenceIndicator level={level} label={SOURCE_LABEL[source]} />}
                </div>
                <p className="mt-0.5 text-xs text-zinc-600">
                  {reason && aiPowered ? `AI: ${reason}` : FIELD_HINT[field.key]}
                </p>
              </div>
              <ColumnSelect field={field} headers={headers} value={columnMap[field.key]} onChange={onChange} required={required} />
            </div>
          );
        })}
      </div>

      {unused.length > 0 && (
        <p className="text-xs text-zinc-600">
          Not used: {unused.slice(0, 8).join(', ')}
          {unused.length > 8 ? ` and ${unused.length - 8} more` : ''}
        </p>
      )}

      {teamsPanel}

      {missing.length > 0 && <Notice tone="warning">Still needed: {missing.map((f) => f.label).join(', ')}.</Notice>}
      {missing.length === 0 && !teamsReady && <Notice tone="warning">Choose Scrum or Kanban for each new team above to continue.</Notice>}

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-4">
        {needsLook > 0 && missing.length === 0 && (
          <span className="mr-auto text-xs text-zinc-500">
            {needsLook} {needsLook === 1 ? 'field needs' : 'fields need'} a second look.
          </span>
        )}
        <button className={BTN_SECONDARY} onClick={onBack}>
          Back
        </button>
        <button className={BTN_PRIMARY} disabled={missing.length > 0 || !teamsReady} onClick={onNext}>
          Continue to values
        </button>
      </div>
    </div>
  );
}
