import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bell, CheckCircle2 } from 'lucide-react';
import { fetchOrgAlerts } from '../../lib/api';
import { useApi } from '../../lib/useApi';
import { ORG_PATH } from '../../lib/paths';
import AlertRow from './AlertRow';

const MAX_SHOWN = 8;

// Nav bar bell: count of active alerts org-wide, and a dropdown of the most
// important ones with inline Acknowledge. Refreshes when alerts or data change
// and when the window regains focus (someone may have synced elsewhere).
export default function AlertBell() {
  const { data, reload, setData } = useApi(fetchOrgAlerts, [], { cacheKey: 'org-alerts', refreshOn: 'alerts' });
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);

  useEffect(() => {
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [reload]);

  // Close on outside click or Escape (focus back to the bell).
  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => {
      if (!containerRef.current?.contains(e.target)) setOpen(false);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const count = data?.count ?? 0;
  const critical = data?.alerts.some((a) => a.severity === 'critical');
  const shown = data?.alerts.slice(0, MAX_SHOWN) ?? [];
  const drop = (alert) =>
    setData((prev) => ({ ...prev, count: prev.count - 1, alerts: prev.alerts.filter((a) => a.id !== alert.id) }));

  return (
    <div className="relative" ref={containerRef}>
      <button
        ref={buttonRef}
        onClick={() => setOpen((o) => !o)}
        className={`relative flex h-8 w-8 items-center justify-center rounded transition-colors ${
          open ? 'bg-white/10 text-white' : 'text-zinc-400 hover:bg-white/5 hover:text-white'
        }`}
        aria-label={count > 0 ? `${count} active alert${count === 1 ? '' : 's'}` : 'No active alerts'}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Bell className="h-4 w-4" />
        {count > 0 && (
          <span
            key={count}
            className={`absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold leading-none text-white ring-2 ring-black animate-pop ${
              critical ? 'bg-rose-500' : 'bg-amber-500 text-black'
            }`}
            style={{ transformOrigin: 'center' }}
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Active alerts"
          className="absolute right-0 top-10 z-30 w-[26rem] max-w-[calc(100vw-2rem)] rounded border border-white/15 bg-surface shadow-2xl shadow-black/70 animate-pop"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <span className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">Alerts</span>
            <span className="text-[11px] text-zinc-600">{count} active</span>
          </div>
          {shown.length === 0 ? (
            <p className="flex items-center justify-center gap-2 px-3 py-8 text-sm text-zinc-500">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              All clear. No active risk signals.
            </p>
          ) : (
            <ul className="max-h-[26rem] divide-y divide-white/5 overflow-y-auto">
              {shown.map((alert) => (
                <AlertRow key={alert.id} alert={alert} compact onNavigate={() => setOpen(false)} onAcknowledged={drop} />
              ))}
            </ul>
          )}
          {count > MAX_SHOWN && (
            <Link
              to={ORG_PATH}
              onClick={() => setOpen(false)}
              className="block border-t border-white/10 px-3 py-2 text-center text-xs text-zinc-400 transition-colors hover:text-white"
            >
              View all {count} on the overview
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
