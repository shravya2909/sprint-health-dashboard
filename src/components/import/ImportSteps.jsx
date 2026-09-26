import { Check } from 'lucide-react';

const STEPS = ['Upload', 'Columns', 'Values', 'Done'];

// Where you are in the import. current: 0..3.
export default function ImportSteps({ current }) {
  return (
    <ol className="flex items-center gap-2 text-xs" aria-label="Import progress">
      {STEPS.map((label, i) => {
        const done = i < current;
        const active = i === current;
        return (
          <li key={label} className="flex items-center gap-2" aria-current={active ? 'step' : undefined}>
            {i > 0 && <span className={`h-px w-6 transition-colors duration-300 sm:w-10 ${done || active ? 'bg-white/40' : 'bg-white/10'}`} aria-hidden="true" />}
            <span className={`flex items-center gap-1.5 transition-colors duration-300 ${active ? 'text-white' : done ? 'text-zinc-400' : 'text-zinc-600'}`}>
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full border text-[10px] font-medium transition-all duration-300 ${
                  done ? 'border-white bg-white text-black' : active ? 'border-white text-white' : 'border-white/15 text-zinc-600'
                }`}
              >
                {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className={active ? 'font-medium' : ''}>{label}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
