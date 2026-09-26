import { ChevronDown } from 'lucide-react';
import { SELECT } from '../../lib/uiClasses';

// Picks which CSV column feeds one data-model field.
export default function ColumnSelect({ field, headers, value, onChange, required }) {
  return (
    <span className="relative w-full sm:w-52">
      <select
        value={value || ''}
        onChange={(e) => onChange(field.key, e.target.value)}
        aria-label={`CSV column for ${field.label}`}
        className={`${SELECT} ${value ? '' : 'text-zinc-500'}`}
      >
        <option value="">{required ? 'Choose a column…' : 'Not in this file'}</option>
        {headers.map((h) => (
          <option key={h} value={h}>
            {h}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" aria-hidden="true" />
    </span>
  );
}
