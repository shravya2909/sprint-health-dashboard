import { ArrowRight, ChevronDown, Loader2 } from 'lucide-react';
import ConfidenceIndicator from './ConfidenceIndicator';
import InfoTooltip from '../ui/InfoTooltip';
import Notice, { ErrorNotice } from '../ui/Notice';
import { CONFIDENCE, MAPPING_TIER, STATUS_VALUE_EXPLANATIONS, TYPE_VALUE_EXPLANATIONS } from '../../lib/mapping';
import { STATUS_LABELS, TYPE_LABELS } from '../../lib/badgeStyles';
import { STATUS_VALUES, TYPE_VALUES } from '../../lib/fields';
import { BTN_PRIMARY, BTN_SECONDARY, CARD_PAD, SELECT } from '../../lib/uiClasses';

const CONFIDENCE_LABEL = {
  [CONFIDENCE.HIGH]: 'Clear match',
  [CONFIDENCE.MEDIUM]: 'Best guess',
  [CONFIDENCE.LOW]: 'Unsure',
  [CONFIDENCE.MANUAL]: 'Set by you',
  [CONFIDENCE.NONE]: 'Needs a value',
};

const CONFIDENCE_NOTE = {
  [CONFIDENCE.HIGH]: 'High confidence — this value’s meaning is unambiguous.',
  [CONFIDENCE.MEDIUM]: 'Medium confidence — a reasonable guess, worth a quick check.',
  [CONFIDENCE.LOW]: 'Low confidence — this is largely a guess. Please double check it.',
  [CONFIDENCE.MANUAL]: 'You chose this value yourself.',
  [CONFIDENCE.NONE]: 'Nothing matched — please choose a value.',
};

// The info icon's popover: what the normalized value means, plus (once AI has
// run) which value it picked for this raw text and why.
function ValueInfo({ raw, chosen, explanations, valueExplanations, level, showReason }) {
  const meaning = chosen ? valueExplanations[chosen] : null;
  return (
    <InfoTooltip label={`About "${raw}"`}>
      {meaning ? (
        <p className="text-zinc-200">{meaning}</p>
      ) : (
        <p className="text-zinc-400">Choose what &ldquo;{raw}&rdquo; means to see an explanation.</p>
      )}
      {showReason && explanations[raw] && (
        <p className="mt-2.5 border-t border-white/10 pt-2.5 text-zinc-400">{explanations[raw]}</p>
      )}
      <p className="mt-2.5 border-t border-white/10 pt-2.5 text-zinc-400">{CONFIDENCE_NOTE[level] || CONFIDENCE_NOTE[CONFIDENCE.NONE]}</p>
    </InfoTooltip>
  );
}

function ValueList({ title, description, values, options, labels, valueExplanations, valueMap, confidence, explanations, showReason, onChange }) {
  if (values.length === 0) return null;
  return (
    <section>
      <h3 className="text-sm font-semibold text-white">{title}</h3>
      <p className="mt-0.5 text-xs text-zinc-500">{description}</p>
      <div className="mt-3 divide-y divide-white/[0.06] rounded border border-white/10">
        {values.map((raw) => {
          const level = confidence[raw] || CONFIDENCE.NONE;
          return (
            <div key={raw} className="flex flex-col gap-2 px-4 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
              <div className="flex min-w-0 items-center gap-2">
                <code className="truncate rounded-sm border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-xs text-zinc-200">{raw}</code>
                <ValueInfo
                  raw={raw}
                  chosen={valueMap[raw]}
                  explanations={explanations}
                  valueExplanations={valueExplanations}
                  level={level}
                  showReason={showReason}
                />
                <ConfidenceIndicator level={level} label={CONFIDENCE_LABEL[level]} />
              </div>
              <span className="flex items-center gap-2">
                <ArrowRight className="hidden h-3.5 w-3.5 text-zinc-700 sm:block" aria-hidden="true" />
                <span className="relative w-full sm:w-44">
                  <select
                    value={valueMap[raw] || ''}
                    onChange={(e) => onChange(raw, e.target.value)}
                    aria-label={`${title} for "${raw}"`}
                    className={`${SELECT} ${valueMap[raw] ? '' : 'border-rose-500/40 text-zinc-500'}`}
                  >
                    <option value="">Choose…</option>
                    {options.map((opt) => (
                      <option key={opt} value={opt}>
                        {labels[opt]}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

// Step 3: what each raw status / type in the file means. The keyword rules in
// lib/mapping.js make an initial guess; AI then confirms, corrects and
// explains each one (see useImportFlow.goToValues), same as column mapping.
export default function ValueMappingStep({
  statusValues,
  typeValues,
  statusMap,
  typeMap,
  statusConfidence,
  typeConfidence,
  statusExplanations = {},
  typeExplanations = {},
  tier,
  aiError,
  onStatusChange,
  onTypeChange,
  onBack,
  onImport,
  importing,
  importError,
  syncedNote,
}) {
  const complete = statusValues.every((v) => statusMap[v]) && typeValues.every((v) => typeMap[v]);
  const unsure = [...statusValues.map((v) => statusConfidence[v]), ...typeValues.map((v) => typeConfidence[v])].filter(
    (c) => c === CONFIDENCE.MEDIUM || c === CONFIDENCE.LOW || c === CONFIDENCE.NONE
  ).length;
  const aiPowered = tier === MAPPING_TIER.AI;

  return (
    <div className={`${CARD_PAD} space-y-6 animate-rise`}>
      <div>
        <h2 className="text-[15px] font-semibold text-white">Confirm what the values mean</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Every tracker words statuses and types differently. Map each one to a standard value so teams compare fairly. Click the{' '}
          <span className="whitespace-nowrap font-medium text-zinc-300">(i)</span> next to a value to see what it means and why we chose it.
        </p>
      </div>

      {syncedNote}

      {tier === MAPPING_TIER.AI_FAILED && (
        <Notice tone="warning">
          AI matching unavailable{aiError ? ` (${aiError})` : ''} — using automatic best-guess matching instead, please review carefully.
        </Notice>
      )}

      <Notice tone={unsure > 0 ? 'warning' : 'success'}>
        {unsure > 0
          ? `${unsure} ${unsure === 1 ? 'value needs' : 'values need'} a look. Everything else matched clearly.`
          : aiPowered
            ? 'AI confirmed every value with high confidence. Just double check.'
            : 'Every value matched on clear keywords. Just confirm.'}
      </Notice>

      <ValueList
        title="Status"
        description="Done counts toward completion. Carried over means unfinished when the sprint ended. Dropped means cancelled or won't do."
        values={statusValues}
        options={STATUS_VALUES}
        labels={STATUS_LABELS}
        valueExplanations={STATUS_VALUE_EXPLANATIONS}
        valueMap={statusMap}
        confidence={statusConfidence}
        explanations={statusExplanations}
        showReason={aiPowered}
        onChange={onStatusChange}
      />
      <ValueList
        title="Type"
        description="Used for sprint composition: how much of each sprint goes to features, bugs and tech debt."
        values={typeValues}
        options={TYPE_VALUES}
        labels={TYPE_LABELS}
        valueExplanations={TYPE_VALUE_EXPLANATIONS}
        valueMap={typeMap}
        confidence={typeConfidence}
        explanations={typeExplanations}
        showReason={aiPowered}
        onChange={onTypeChange}
      />

      <ErrorNotice error={importError} prefix="Import failed." />

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/5 pt-4">
        <button className={BTN_SECONDARY} disabled={importing} onClick={onBack}>
          Back
        </button>
        <button className={BTN_PRIMARY} disabled={!complete || importing} onClick={onImport}>
          {importing && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
          {importing ? 'Importing…' : 'Import'}
        </button>
      </div>
    </div>
  );
}
