import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Loader2 } from 'lucide-react';
import { acknowledgeAlert, notifyAlertsChanged } from '../../lib/api';
import { timeAgo } from '../../lib/format';
import { teamPath } from '../../lib/paths';
import { SEVERITY_COLORS } from '../../lib/chartColors';
import { SeverityBadge } from '../ui/Badge';
import { sprintLabel } from '../../lib/units';

// One alert: severity, team, what's happening, since when, and Acknowledge.
// Acknowledging plays a short confirm-and-collapse before the parent drops the
// row, so the list doesn't jump and it's clear what happened.
//
// compact: the nav bell's variant (no detail line). showTeam: false on a
// team's own page.
export default function AlertRow({ alert, showTeam = true, compact = false, onAcknowledged, onNavigate }) {
  const [phase, setPhase] = useState('idle'); // idle | busy | done
  const [error, setError] = useState(null);

  async function acknowledge(e) {
    e.preventDefault();
    e.stopPropagation();
    setPhase('busy');
    setError(null);
    try {
      await acknowledgeAlert(alert.id);
      setPhase('done');
      // Let the collapse finish before the row is removed and others refresh.
      setTimeout(() => {
        onAcknowledged?.(alert);
        notifyAlertsChanged();
      }, 320);
    } catch (err) {
      setError(err);
      setPhase('idle');
    }
  }

  const streakSprints = alert.details?.sprints;
  const critical = alert.severity === 'critical';

  return (
    <li
      className={`group relative flex items-start gap-3 ${compact ? 'px-3 py-2.5' : 'py-3'} ${phase === 'done' ? 'animate-collapse' : ''}`}
    >
      <span className="relative mt-1.5 flex h-2 w-2 shrink-0" aria-hidden="true">
        {critical && <span className="absolute inset-0 animate-ping rounded-full opacity-50" style={{ background: SEVERITY_COLORS.critical }} />}
        <span className="relative h-2 w-2 rounded-full" style={{ background: SEVERITY_COLORS[alert.severity] }} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          <SeverityBadge severity={alert.severity} />
          {showTeam && (
            <Link to={teamPath(alert.teamId)} onClick={onNavigate} className="font-medium text-zinc-300 transition-colors hover:text-white">
              {alert.team}
            </Link>
          )}
          <span className="text-zinc-600" title={new Date(alert.createdAt).toLocaleString()}>
            {timeAgo(alert.createdAt)}
          </span>
        </div>
        <p className="mt-1 text-sm text-zinc-200">{alert.label}</p>
        {!compact && alert.details?.detail && (
          <p className="mt-0.5 text-xs text-zinc-500">
            {alert.details.detail}
            {streakSprints?.length > 0 && (
              <span className="text-zinc-600"> · {streakSprints.map(sprintLabel).join(', ')}</span>
            )}
          </p>
        )}
        {error && <p className="mt-1 text-xs text-rose-400">Couldn't acknowledge: {error.message}</p>}
      </div>
      <button
        onClick={acknowledge}
        disabled={phase !== 'idle'}
        className={`inline-flex shrink-0 items-center gap-1 rounded border px-2 py-1 text-[11px] font-medium transition-all duration-150 ${
          phase === 'done'
            ? 'border-emerald-500/30 text-emerald-400'
            : 'border-white/15 text-zinc-400 hover:border-white/25 hover:bg-white/5 hover:text-white disabled:opacity-60'
        }`}
        title="Acknowledge: hide this alert until the trend resolves and re-triggers"
      >
        {phase === 'busy' ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
        {phase === 'done' ? 'Acknowledged' : 'Acknowledge'}
      </button>
    </li>
  );
}
