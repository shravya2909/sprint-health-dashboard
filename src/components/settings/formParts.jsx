import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ErrorNotice } from '../ui/Notice';
import { BTN_DANGER, BTN_SECONDARY, CARD_PAD } from '../../lib/uiClasses';

// Building blocks shared by the settings sections (team details, issue-tracker
// sync, Slack), so each one is laid out and behaves the same way.

export function SettingsSection({ id, title, description, children }) {
  return (
    <section className={`${CARD_PAD} animate-rise`} aria-labelledby={id}>
      <h2 id={id} className="text-sm font-semibold text-white">
        {title}
      </h2>
      {description && <p className="mt-0.5 text-xs text-zinc-500">{description}</p>}
      {children}
    </section>
  );
}

// Green dot + "Connected to X (detail) — status", with actions on the right.
export function ConnectedStatus({ label, detail, status, children }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <span className="relative flex h-2 w-2" aria-hidden="true">
        <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40 animate-ping [animation-iteration-count:2]" />
        <span className="relative h-2 w-2 rounded-full bg-emerald-400" />
      </span>
      <p className="text-sm text-zinc-200">
        Connected to {label}
        {detail && <span className="text-zinc-400"> ({detail})</span>}
        {status && <span className="text-zinc-500"> · {status}</span>}
      </p>
      {children && <div className="ml-auto flex items-center gap-2">{children}</div>}
    </div>
  );
}

// "Disconnect X" link that expands into an inline confirmation.
export function DisconnectControl({ label, consequence, onDisconnect }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function disconnect() {
    setBusy(true);
    setError(null);
    try {
      await onDisconnect();
    } catch (err) {
      setError(err);
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 border-t border-white/5 pt-3 text-xs text-zinc-500">
      {confirming ? (
        <div className="flex flex-wrap items-center gap-3 animate-fade-in">
          <span className="mr-auto">
            Disconnect {label}? {consequence}
          </span>
          <button className={BTN_SECONDARY} onClick={() => setConfirming(false)} disabled={busy}>
            Keep connected
          </button>
          <button className={BTN_DANGER} onClick={disconnect} disabled={busy}>
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            {busy ? 'Disconnecting…' : 'Disconnect'}
          </button>
        </div>
      ) : (
        <button className="underline decoration-white/20 underline-offset-2 transition-colors hover:text-white" onClick={() => setConfirming(true)}>
          Disconnect {label}
        </button>
      )}
      <ErrorNotice error={error} prefix={`Couldn't disconnect ${label}.`} />
    </div>
  );
}
