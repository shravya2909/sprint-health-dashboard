import { BellRing, CheckCircle2 } from 'lucide-react';
import Panel from '../ui/Panel';
import { ErrorNotice } from '../ui/Notice';
import { TextLines } from '../ui/Skeleton';
import AlertRow from './AlertRow';
import { plural } from '../../lib/format';

// Org-wide feed of active alerts (critical first, then newest). With nothing
// active it shrinks to one reassuring line instead of an empty box.
// feed: { data, error, loading, reload, setData } from useApi(fetchOrgAlerts).
export default function SignalsPanel({ feed }) {
  const { data, error, loading, reload, setData } = feed;

  if (data && data.count === 0) {
    return (
      <p className="flex items-center gap-2 rounded border border-white/10 bg-surface px-4 py-3 text-sm text-zinc-400 animate-rise">
        <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
        No active risk signals. Every team's recent trend is stable.
      </p>
    );
  }

  const critical = data?.alerts.filter((a) => a.severity === 'critical').length ?? 0;
  const drop = (alert) =>
    setData((prev) => ({ ...prev, count: prev.count - 1, alerts: prev.alerts.filter((a) => a.id !== alert.id) }));

  return (
    <Panel
      icon={BellRing}
      title="Needs attention"
      meta={data ? `${plural(data.count, 'active signal')}${critical ? ` · ${critical} critical` : ''}` : null}
      bodyClassName="px-4 py-1"
      className={`animate-rise ${critical ? 'border-rose-500/25' : ''}`}
    >
      {loading && <TextLines lines={2} className="py-3" />}
      {error && !data && <ErrorNotice error={error} prefix="Couldn't load alerts." className="my-3" />}
      {data && (
        <ul className="divide-y divide-white/5">
          {data.alerts.map((alert) => (
            <AlertRow key={alert.id} alert={alert} onAcknowledged={drop} />
          ))}
        </ul>
      )}
      {error && data && (
        <p className="py-2 text-xs text-zinc-600">
          Showing the last loaded alerts.{' '}
          <button onClick={reload} className="underline underline-offset-2 hover:text-zinc-300">
            Retry
          </button>
        </p>
      )}
    </Panel>
  );
}
