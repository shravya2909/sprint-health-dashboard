import { CARD } from '../../lib/uiClasses';

// A bordered surface with a compact mono header — the app's standard container
// for a self-contained feature (signals, goal, AI summary, settings sections).
//
// icon/title: header label. meta: quiet text on the right (counts, dates).
// actions: controls on the right, after meta. Omit title for a headerless panel.
export default function Panel({
  icon: Icon,
  title,
  meta,
  actions,
  children,
  className = '',
  bodyClassName = 'p-4',
  as: Tag = 'section',
  ...rest
}) {
  return (
    <Tag className={`${CARD} ${className}`} {...rest}>
      {title && (
        <header className="flex min-h-10 items-center gap-2 border-b border-white/10 px-4 py-2">
          {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-zinc-500" strokeWidth={1.75} aria-hidden="true" />}
          <h3 className="font-mono text-[11px] font-medium uppercase tracking-wider text-zinc-400">{title}</h3>
          {(meta || actions) && (
            <div className="ml-auto flex items-center gap-2">
              {meta && <span className="text-[11px] text-zinc-600">{meta}</span>}
              {actions}
            </div>
          )}
        </header>
      )}
      <div className={bodyClassName}>{children}</div>
    </Tag>
  );
}
