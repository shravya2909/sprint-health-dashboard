import { Link } from 'react-router-dom';
import { BTN_PRIMARY, BTN_SECONDARY } from '../../lib/uiClasses';

// Centered "nothing here" state with an icon, a sentence that explains why,
// and the one action that fixes it.
//
// ctaTo / ctaLabel: primary link. secondaryTo / secondaryLabel: optional
// second link. action: custom element instead of links. compact: for use
// inside a panel rather than as a whole page.
export default function EmptyState({
  icon: Icon,
  title,
  message,
  ctaLabel,
  ctaTo,
  secondaryLabel,
  secondaryTo,
  action,
  compact = false,
}) {
  return (
    <div
      className={
        compact
          ? 'flex flex-col items-center px-6 py-10 text-center animate-fade-in'
          : 'mx-auto mt-6 flex max-w-md flex-col items-center rounded border border-dashed border-white/10 px-8 py-14 text-center animate-rise'
      }
    >
      {Icon && (
        <div className="relative mb-4 flex h-11 w-11 items-center justify-center rounded border border-white/10 bg-gradient-to-b from-white/[0.07] to-transparent">
          <Icon className="h-5 w-5 text-zinc-400" strokeWidth={1.5} aria-hidden="true" />
        </div>
      )}
      <h2 className="text-[15px] font-semibold text-white">{title}</h2>
      {message && <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-zinc-500">{message}</p>}
      {(action || ctaTo || secondaryTo) && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {action}
          {ctaLabel && ctaTo && (
            <Link to={ctaTo} className={BTN_PRIMARY}>
              {ctaLabel}
            </Link>
          )}
          {secondaryLabel && secondaryTo && (
            <Link to={secondaryTo} className={BTN_SECONDARY}>
              {secondaryLabel}
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
