import { useState } from 'react';
import { Flag, Loader2, Pencil } from 'lucide-react';
import Panel from '../ui/Panel';
import { ErrorNotice } from '../ui/Notice';
import { BADGE_COLORS, GOAL_LABELS, GOAL_STATUS_VALUES, tintStyle } from '../../lib/badgeStyles';
import { BTN_INLINE, BTN_PRIMARY, BTN_SECONDARY, INPUT } from '../../lib/uiClasses';

const MAX_GOAL_LENGTH = 1000; // matches server/lib/sprintGoals.js

// The sprint's goal and whether it was met. Controlled: `onSave(patch)` saves
// { sprintGoal } or { goalMet } and resolves when done; the parent owns the data.
// Assessing a goal can raise or clear the "goal missed" trend.
export default function SprintGoalCard({ goal, goalMet, onSave, unit, className = '' }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(null); // null | 'goal' | assessment value
  const [error, setError] = useState(null);

  async function save(patch, what) {
    setSaving(what);
    setError(null);
    try {
      await onSave(patch);
      return true;
    } catch (err) {
      setError(err);
      return false;
    } finally {
      setSaving(null);
    }
  }

  function startEditing() {
    setDraft(goal || '');
    setError(null);
    setEditing(true);
  }

  async function submit(e) {
    e.preventDefault();
    if (await save({ sprintGoal: draft }, 'goal')) setEditing(false);
  }

  return (
    <Panel
      icon={Flag}
      title={`${unit.One} goal`}
      className={className}
      actions={
        goal &&
        !editing && (
          <button className={BTN_INLINE} onClick={startEditing}>
            <Pencil className="h-3 w-3" />
            Edit
          </button>
        )
      }
    >
      {editing ? (
        <form onSubmit={submit}>
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setEditing(false);
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit(e);
            }}
            maxLength={MAX_GOAL_LENGTH}
            rows={3}
            autoFocus
            placeholder={`What is this ${unit.one} meant to achieve?`}
            aria-label={`${unit.One} goal`}
            className={`${INPUT} resize-y leading-relaxed`}
          />
          <div className="mt-3 flex items-center justify-end gap-2">
            <span className="mr-auto text-[11px] text-zinc-600">
              {draft.length > MAX_GOAL_LENGTH * 0.8 ? `${MAX_GOAL_LENGTH - draft.length} characters left` : 'Ctrl+Enter to save'}
            </span>
            <button type="button" className={BTN_SECONDARY} onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className={BTN_PRIMARY} disabled={saving}>
              {saving === 'goal' && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save goal
            </button>
          </div>
        </form>
      ) : goal ? (
        <p className="whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">{goal}</p>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-zinc-500">No goal set. A goal gives the numbers something to be judged against.</p>
          <button onClick={startEditing} className={BTN_SECONDARY}>
            Set a goal
          </button>
        </div>
      )}

      {!editing && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
          <span className="mr-1 text-[11px] font-medium uppercase tracking-wider text-zinc-500">Outcome</span>
          <div className="inline-flex gap-1" role="radiogroup" aria-label="Was the goal met?">
            {GOAL_STATUS_VALUES.map((value) => {
              const selected = goalMet === value;
              return (
                <button
                  key={value}
                  role="radio"
                  aria-checked={selected}
                  onClick={() => save({ goalMet: selected ? null : value }, value)}
                  disabled={saving !== null}
                  title={selected ? 'Click again to clear' : undefined}
                  className={`inline-flex items-center gap-1 rounded-sm px-2 py-1 text-xs font-medium transition-all duration-150 disabled:cursor-wait ${
                    selected ? 'scale-[1.02]' : 'text-zinc-500 ring-1 ring-inset ring-white/10 hover:bg-white/5 hover:text-zinc-200'
                  }`}
                  style={selected ? tintStyle(BADGE_COLORS.goal[value]) : undefined}
                >
                  {saving === value && <Loader2 className="h-3 w-3 animate-spin" />}
                  {GOAL_LABELS[value]}
                </button>
              );
            })}
          </div>
          {!goalMet && <span className="text-[11px] text-zinc-600">Not assessed</span>}
        </div>
      )}

      <ErrorNotice error={error} prefix="Couldn't save." />
    </Panel>
  );
}
