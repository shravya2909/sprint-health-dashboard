import { useEffect, useId, useRef } from 'react';

// Modal dialog. Escape and the backdrop close it; focus moves inside on open
// and returns to whatever had it on close; Tab stays inside.
export default function Dialog({ open, onClose, title, description, children, footer, width = 'max-w-md' }) {
  const panelRef = useRef(null);
  const titleId = useId();
  const descId = useId();
  // Read through a ref so an inline onClose doesn't re-run the focus effect.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    const panel = panelRef.current;
    const focusables = () =>
      [...panel.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.disabled
      );
    (panel.querySelector('[data-autofocus]') || focusables()[0] || panel).focus();

    function onKeyDown(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        const els = focusables();
        if (els.length === 0) return;
        const first = els[0];
        const last = els[els.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    }
    document.addEventListener('keydown', onKeyDown, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = overflow;
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[18vh]">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
        className={`relative w-full ${width} rounded border border-white/15 bg-surface shadow-2xl shadow-black animate-pop`}
        style={{ transformOrigin: 'top center' }}
      >
        {(title || description) && (
          <div className="px-5 pt-5">
            {title && (
              <h2 id={titleId} className="text-[15px] font-semibold text-white">
                {title}
              </h2>
            )}
            {description && (
              <p id={descId} className="mt-1.5 text-sm leading-relaxed text-zinc-400">
                {description}
              </p>
            )}
          </div>
        )}
        {children && <div className="px-5 pt-4">{children}</div>}
        {footer && <div className="mt-5 flex justify-end gap-2 border-t border-white/10 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}
