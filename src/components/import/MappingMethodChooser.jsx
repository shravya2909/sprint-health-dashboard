import { FileSpreadsheet, SlidersHorizontal, Sparkles } from 'lucide-react';
import Notice from '../ui/Notice';
import { BTN_PRIMARY, BTN_SECONDARY, CARD_PAD } from '../../lib/uiClasses';
import { plural } from '../../lib/format';

// Right after parsing: let the app suggest a mapping (name matching, confirmed
// and explained by AI), or start from name matches alone and do the rest by hand.
export default function MappingMethodChooser({ fileName, headerCount, rowCount, malformedRowCount = 0, onAuto, onManual, onBack }) {
  return (
    <div className={`${CARD_PAD} space-y-5 animate-rise`}>
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/10 bg-white/5">
          <FileSpreadsheet className="h-4 w-4 text-zinc-300" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold text-white">{fileName}</h2>
          <p className="mt-0.5 text-sm text-zinc-500">
            {plural(rowCount, 'row')} · {plural(headerCount, 'column')}
          </p>
        </div>
      </div>

      {malformedRowCount > 0 && (
        <Notice tone="warning">
          {plural(malformedRowCount, 'row has', 'rows have')} a different number of columns than the header. They're still imported
          where possible; rows missing a team or ticket ID are skipped and counted in the summary.
        </Notice>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <button
          onClick={onAuto}
          autoFocus
          className="group flex flex-col rounded border border-white/25 bg-white/[0.03] p-4 text-left transition-colors hover:border-white/40 hover:bg-white/[0.05]"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            Auto-map
            <span className="rounded-sm border border-white/15 px-1.5 py-px text-[10px] font-medium uppercase tracking-wider text-zinc-400">
              Recommended
            </span>
          </span>
          <span className="mt-1.5 flex-1 text-sm leading-relaxed text-zinc-500">
            Matches headers by name, then sends the headers and 5 sample rows to AI to confirm, correct and explain every field. You
            review everything before it's imported.
          </span>
          <span className={`${BTN_PRIMARY} mt-4 self-start`}>Auto-map columns</span>
        </button>

        <button
          onClick={onManual}
          className="group flex flex-col rounded border border-white/10 p-4 text-left transition-colors hover:border-white/25 hover:bg-white/[0.02]"
        >
          <span className="flex items-center gap-2 text-sm font-semibold text-white">
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            Map it myself
          </span>
          <span className="mt-1.5 flex-1 text-sm leading-relaxed text-zinc-500">
            Start from name matches and set the rest yourself. Nothing from the file leaves your server.
          </span>
          <span className={`${BTN_SECONDARY} mt-4 self-start`}>Map manually</span>
        </button>
      </div>

      <div className="flex justify-end border-t border-white/5 pt-4">
        <button className={BTN_SECONDARY} onClick={onBack}>
          Choose another file
        </button>
      </div>
    </div>
  );
}
