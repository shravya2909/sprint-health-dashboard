import { AlertTriangle, RefreshCw, WifiOff } from 'lucide-react';
import EmptyState from './EmptyState';
import { BTN_SECONDARY } from '../../lib/uiClasses';

// What a page shows when its data couldn't be loaded.
//
// notFound: EmptyState props used for a 404 ("Team not found", with a way
// back). Anything else is a real failure: show the server's message and a
// retry. A connection failure (status 0) gets its own framing, because the fix
// is starting the backend, not retrying.
export function PageError({ error, onRetry, notFound }) {
  if (error?.status === 404 && notFound) return <EmptyState {...notFound} />;

  const offline = error?.status === 0;
  const Icon = offline ? WifiOff : AlertTriangle;
  return (
    <div className="mx-auto mt-10 max-w-md text-center animate-rise" role="alert">
      <div className="mx-auto flex h-10 w-10 items-center justify-center rounded border border-rose-500/20 bg-rose-500/[0.06]">
        <Icon className="h-4 w-4 text-rose-400" aria-hidden="true" />
      </div>
      <h2 className="mt-4 text-[15px] font-semibold text-white">
        {offline ? "Can't reach the server" : "This page couldn't load"}
      </h2>
      <p className="mt-1.5 text-sm leading-relaxed text-zinc-500">{error?.message || 'Something went wrong.'}</p>
      {onRetry && (
        <button className={`${BTN_SECONDARY} mt-5`} onClick={onRetry}>
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
      )}
    </div>
  );
}
