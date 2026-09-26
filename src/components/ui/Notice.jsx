import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';

const TONES = {
  error: { Icon: XCircle, box: 'border-rose-500/20 bg-rose-500/[0.06] text-rose-300', icon: 'text-rose-400' },
  warning: { Icon: AlertTriangle, box: 'border-amber-500/20 bg-amber-500/[0.06] text-amber-200', icon: 'text-amber-400' },
  success: { Icon: CheckCircle2, box: 'border-emerald-500/20 bg-emerald-500/[0.06] text-emerald-200', icon: 'text-emerald-400' },
  info: { Icon: Info, box: 'border-white/10 bg-white/[0.03] text-zinc-300', icon: 'text-zinc-400' },
};

// Inline message banner. One component for every error, warning, success and
// info callout, so they all read the same.
//
// tone: 'error' | 'warning' | 'success' | 'info'. icon overrides the default.
// action: optional control on the right (e.g. a Retry button).
export default function Notice({ tone = 'info', icon, title, children, action, className = '', role }) {
  const t = TONES[tone] || TONES.info;
  const Icon = icon || t.Icon;
  return (
    <div
      role={role ?? (tone === 'error' ? 'alert' : undefined)}
      className={`flex items-start gap-2.5 rounded border px-3.5 py-2.5 text-sm animate-fade-in ${t.box} ${className}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${t.icon}`} aria-hidden="true" />
      <div className="min-w-0 flex-1 leading-relaxed">
        {title && <p className="font-medium">{title}</p>}
        {children && <div className={title ? 'mt-0.5 opacity-80' : ''}>{children}</div>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

// An API error as a Notice. Keeps the message the server wrote (they're written
// for users) and prefixes what was being attempted.
export function ErrorNotice({ error, prefix, className = 'mt-3', action }) {
  if (!error) return null;
  return (
    <Notice tone="error" className={className} action={action}>
      {prefix && <span className="font-medium">{prefix} </span>}
      {error.message || String(error)}
    </Notice>
  );
}
