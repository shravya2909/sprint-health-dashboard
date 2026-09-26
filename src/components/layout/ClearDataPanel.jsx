import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Trash2 } from 'lucide-react';
import { clearAllData } from '../../lib/api';
import Dialog from '../ui/Dialog';
import { ErrorNotice } from '../ui/Notice';
import { BTN_DANGER, BTN_SECONDARY, EYEBROW, INPUT } from '../../lib/uiClasses';
import { ORG_PATH } from '../../lib/paths';
import { plural } from '../../lib/format';

const CONFIRM_WORD = 'delete';

// "Danger zone" for wiping every team (with their sprints, tickets, goals,
// summaries, integrations and alerts). Typing a word to confirm, because this
// can't be undone and there's no trash.
export default function ClearDataPanel({ teamCount = 0 }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function clear() {
    setBusy(true);
    setError(null);
    try {
      await clearAllData();
      setOpen(false);
      navigate(ORG_PATH);
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  function close() {
    if (busy) return;
    setOpen(false);
    setTyped('');
    setError(null);
  }

  return (
    <section className="rounded border border-rose-500/15 p-5" aria-labelledby="danger-heading">
      <h2 id="danger-heading" className={EYEBROW}>
        Manage data
      </h2>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-lg text-sm text-zinc-500">
          Delete every team and all of their sprints, tickets, goals, summaries, integrations and alerts. Useful for starting a
          demo over. This can't be undone.
        </p>
        <button className={BTN_DANGER} onClick={() => setOpen(true)} disabled={teamCount === 0}>
          <Trash2 className="h-3.5 w-3.5" />
          Clear all data
        </button>
      </div>

      <Dialog
        open={open}
        onClose={close}
        title="Clear all data?"
        description={`This permanently deletes ${plural(teamCount, 'team')} and everything under them. Imported CSVs and synced history are gone for good.`}
        footer={
          <>
            <button className={BTN_SECONDARY} onClick={close} disabled={busy}>
              Cancel
            </button>
            <button className={BTN_DANGER} onClick={clear} disabled={typed.trim().toLowerCase() !== CONFIRM_WORD || busy}>
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
              {busy ? 'Deleting…' : 'Delete everything'}
            </button>
          </>
        }
      >
        <label className="block text-sm text-zinc-400">
          Type <span className="font-mono text-zinc-200">{CONFIRM_WORD}</span> to confirm
          <input
            data-autofocus
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && typed.trim().toLowerCase() === CONFIRM_WORD && clear()}
            className={`${INPUT} mt-2 font-mono`}
            autoComplete="off"
            spellCheck={false}
          />
        </label>
        <ErrorNotice error={error} prefix="Couldn't clear data." />
      </Dialog>
    </section>
  );
}
