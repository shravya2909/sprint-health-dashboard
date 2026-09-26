import { ChevronDown } from 'lucide-react';
import { EYEBROW, SELECT } from '../../lib/uiClasses';

// Labelled native select with the app's styling. Native on purpose: it's the
// most accessible picker, and mobile gets the platform's own sheet.
// options: [value] or [{ value, label }]
export default function Select({ label, value, onChange, options, getLabel, className = '', disabled, id }) {
  const items = options.map((o) => (typeof o === 'object' ? o : { value: o, label: getLabel ? getLabel(o) : o }));
  return (
    <label className={`flex flex-col gap-1.5 ${className}`}>
      {label && <span className={EYEBROW}>{label}</span>}
      <span className="relative">
        <select id={id} value={value} onChange={onChange} disabled={disabled} className={SELECT}>
          {items.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
      </span>
    </label>
  );
}
