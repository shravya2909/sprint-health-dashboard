import { useState } from 'react';
import { KeyRound, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { generateSprintSummary } from '../../lib/api';
import Panel from '../ui/Panel';
import Notice, { ErrorNotice } from '../ui/Notice';
import { TextLines } from '../ui/Skeleton';
import { BTN_INLINE, BTN_SECONDARY } from '../../lib/uiClasses';
import { plural, timeAgo } from '../../lib/format';

// A short, specific read of the sprint from Claude, cached on the sprint.
//
// summary: { summary, generatedAt } or null. onGenerated(summary) lets the
// page keep its copy current. ticketCount: nothing to summarize at 0.
export default function AiSummaryCard({ sprintId, summary, onGenerated, ticketCount, unitOne = 'sprint', className = '' }) {
  const [status, setStatus] = useState('idle'); // idle | generating
  const [error, setError] = useState(null);
  // Bumped on each new summary so the reveal animation replays.
  const [revealKey, setRevealKey] = useState(0);

  async function generate() {
    setStatus('generating');
    setError(null);
    try {
      const result = await generateSprintSummary(sprintId);
      onGenerated?.(result);
      setRevealKey((k) => k + 1);
    } catch (err) {
      setError(err);
    } finally {
      setStatus('idle');
    }
  }

  const generating = status === 'generating';
  // 500 is specifically requireAnthropic's "no key configured at all" response
  // (server/routes/ai.js). Everything else — a rejected/expired key, rate
  // limits, network errors — comes back as a normal ErrorNotice with the
  // server's actual message, not this fixed "go add a key" hint. The old
  // check matched on the error text containing "ANTHROPIC_API_KEY", which
  // also appears in the "your key was rejected" message, so a real but
  // invalid key showed the wrong ("you have no key") hint.
  const missingKey = error?.status === 500;

  return (
    <Panel
      icon={Sparkles}
      title="AI summary"
      className={className}
      meta={summary && !generating ? <span title={new Date(summary.generatedAt).toLocaleString()}>{timeAgo(summary.generatedAt)}</span> : null}
      actions={
        summary && (
          <button className={BTN_INLINE} onClick={generate} disabled={generating} title="Write a fresh summary">
            <RefreshCw className={`h-3 w-3 ${generating ? 'animate-spin' : ''}`} />
            {generating ? 'Writing…' : 'Regenerate'}
          </button>
        )
      }
    >
      {summary ? (
        <div className="relative">
          <p
            key={revealKey}
            className={`font-mono text-[13px] leading-relaxed text-zinc-200 transition-opacity duration-300 ${
              generating ? 'opacity-30' : revealKey > 0 ? 'animate-reveal' : ''
            }`}
          >
            {summary.summary}
          </p>
          {generating && <div className="absolute inset-0 animate-shimmer rounded" aria-hidden="true" />}
        </div>
      ) : generating ? (
        <div aria-live="polite">
          <TextLines lines={3} />
          <p className="mt-3 flex items-center gap-2 text-xs text-zinc-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            Reading {plural(ticketCount, 'ticket')} and writing a summary…
          </p>
        </div>
      ) : (
        <div className="flex h-full flex-col justify-between gap-4">
          <p className="text-sm leading-relaxed text-zinc-500">
            {ticketCount === 0
              ? `Nothing to summarize yet: this ${unitOne} has no tickets.`
              : `Two or three sentences on what went well, what didn't, and any risk worth raising. The ${unitOne}'s numbers and ticket list are sent to the Anthropic API.`}
          </p>
          <button className={`${BTN_SECONDARY} self-start`} onClick={generate} disabled={ticketCount === 0}>
            <Sparkles className="h-3.5 w-3.5" />
            Generate summary
          </button>
        </div>
      )}

      {error &&
        (missingKey ? (
          <Notice tone="warning" icon={KeyRound} className="mt-3" title="AI summaries aren't set up on this server">
            Add <code className="font-mono text-amber-100">ANTHROPIC_API_KEY</code> to <code className="font-mono text-amber-100">.env</code> and
            restart the backend.
          </Notice>
        ) : (
          <ErrorNotice
            error={error}
            prefix="Couldn't write a summary."
            action={
              <button onClick={generate} className="text-xs font-medium underline underline-offset-2 hover:text-white">
                Retry
              </button>
            }
          />
        ))}
    </Panel>
  );
}
