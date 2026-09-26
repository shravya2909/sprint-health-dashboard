import { useEffect, useId, useRef, useState } from 'react';
import { Info } from 'lucide-react';

// A small (i) icon that opens a plain-language explainer on click or focus.
// Used on the CSV mapping screens so someone with no PM background can learn
// what a field or value means, which column/value it matched, and why —
// without cluttering the row when they don't need it.
//
// children renders the popover body; the trigger itself carries the a11y
// wiring (aria-expanded/aria-describedby) so screen readers announce it as
// a disclosure, not a plain button.
export default function InfoTooltip({ label = 'More info', children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!open) return undefined;
    function onPointerDown(e) {
      if (!rootRef.current?.contains(e.target)) setOpen(false);
    }
    function onKeyDown(e) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <span ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-4 w-4 items-center justify-center rounded-full text-zinc-500 transition-colors hover:text-zinc-200 focus-visible:text-zinc-200"
      >
        <Info className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
      {open && (
        <div
          id={id}
          role="tooltip"
          className="animate-pop absolute left-1/2 top-full z-10 mt-2 w-72 -translate-x-1/2 rounded border border-white/15 bg-surface-raised p-3 text-xs leading-relaxed text-zinc-300 shadow-xl shadow-black/60"
        >
          {children}
        </div>
      )}
    </span>
  );
}
