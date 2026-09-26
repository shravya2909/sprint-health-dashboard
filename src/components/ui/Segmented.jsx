// Segmented control: a row of mutually exclusive options, for small choices
// that should be visible at a glance (filters, time windows). Arrow keys move
// between options, as in a native radio group.
//
// options: [{ value, label, count?, disabled? }]
export default function Segmented({ options, value, onChange, label, size = 'md', className = '' }) {
  const pad = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-[13px]';

  function onKeyDown(e) {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const enabled = options.filter((o) => !o.disabled);
    const i = enabled.findIndex((o) => o.value === value);
    const next = enabled[(i + (e.key === 'ArrowRight' ? 1 : enabled.length - 1)) % enabled.length];
    onChange(next.value);
    e.currentTarget.querySelector(`[data-value="${CSS.escape(String(next.value))}"]`)?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`inline-flex items-center gap-0.5 rounded border border-white/10 bg-black p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const selected = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={selected}
            data-value={opt.value}
            tabIndex={selected ? 0 : -1}
            disabled={opt.disabled}
            onClick={() => onChange(opt.value)}
            className={`inline-flex items-center gap-1.5 rounded-sm font-medium whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-40 ${pad} ${
              selected ? 'bg-white/[0.12] text-white' : 'text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span className={`tabular text-[11px] ${selected ? 'text-zinc-300' : 'text-zinc-600'}`}>{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
