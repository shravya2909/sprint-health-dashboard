// Keyboard shortcut hint.
export default function Kbd({ children, className = '' }) {
  return (
    <kbd
      className={`inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-sm border border-white/15 bg-white/5 px-1 font-mono text-[10px] font-medium text-zinc-400 ${className}`}
    >
      {children}
    </kbd>
  );
}

