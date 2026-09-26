// Centralized semantic tone -> Tailwind class mapping, so "good/warning/bad"
// always renders with the same colors across stat cards, badges, and charts.
// Dark-surface tuned: muted tint backgrounds, 400-level text for contrast.
export const TONE_CLASSES = {
  good: {
    text: 'text-emerald-400',
    bg: 'bg-emerald-500/10',
    ring: 'ring-emerald-500/20',
    dot: 'bg-emerald-400',
    solidBg: 'bg-emerald-500',
  },
  warning: {
    text: 'text-amber-400',
    bg: 'bg-amber-500/10',
    ring: 'ring-amber-500/20',
    dot: 'bg-amber-400',
    solidBg: 'bg-amber-500',
  },
  bad: {
    text: 'text-rose-400',
    bg: 'bg-rose-500/10',
    ring: 'ring-rose-500/20',
    dot: 'bg-rose-400',
    solidBg: 'bg-rose-500',
  },
  neutral: {
    text: 'text-zinc-400',
    bg: 'bg-white/5',
    ring: 'ring-white/10',
    dot: 'bg-zinc-500',
    solidBg: 'bg-zinc-500',
  },
  // Vercel's own "accent" is neutral white, not a saturated color.
  accent: {
    text: 'text-zinc-100',
    bg: 'bg-white/5',
    ring: 'ring-white/10',
    dot: 'bg-white',
    solidBg: 'bg-white',
  },
};

export function toneClasses(tone) {
  return TONE_CLASSES[tone] || TONE_CLASSES.neutral;
}
