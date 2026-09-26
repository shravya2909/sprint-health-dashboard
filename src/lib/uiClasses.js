// Shared class fragments, so every surface, table, field and button in the app
// is built from the same few decisions. Vercel-style: sharp corners, 1px
// borders instead of shadows, near-black surfaces, white as the accent.

export const CARD = 'rounded border border-white/10 bg-surface';
export const CARD_PAD = `${CARD} p-5 sm:p-6`;

// Section label: small, uppercase, wide tracking, muted.
export const EYEBROW = 'text-[11px] font-medium uppercase tracking-wider text-zinc-500';

// Tables
export const TABLE_WRAP = 'overflow-x-auto rounded border border-white/10';
export const TH =
  'sticky top-0 z-[1] whitespace-nowrap border-b border-white/10 bg-surface px-4 py-2.5 text-left text-[11px] font-medium uppercase tracking-wider text-zinc-500';
// No default text color, so a tone color appended by the caller always wins
// the cascade — Tailwind utilities of equal specificity are resolved by
// stylesheet order, not by position in the className string.
export const TD_BASE = 'whitespace-nowrap px-4 py-2.5 text-sm';
export const TD = `${TD_BASE} text-zinc-300`;
export const TR = 'border-b border-white/5 transition-colors duration-150 last:border-b-0 hover:bg-white/[0.035]';

// Form fields
export const INPUT =
  'w-full rounded border border-white/15 bg-black px-3 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 transition-colors hover:border-white/25 focus:border-white/40 focus:outline-none disabled:opacity-50';
export const SELECT = `${INPUT} appearance-none pr-8`;
export const FIELD_LABEL = `block ${EYEBROW}`;

// Buttons. Primary is Vercel's inverted white button.
const BTN_BASE =
  'inline-flex items-center justify-center gap-1.5 rounded text-sm font-medium transition-[background-color,color,opacity,border-color] duration-150 disabled:cursor-not-allowed disabled:opacity-40';
export const BTN_PRIMARY = `${BTN_BASE} bg-white px-3.5 py-1.5 text-black hover:bg-zinc-200 active:bg-zinc-300`;
export const BTN_SECONDARY = `${BTN_BASE} border border-white/15 px-3.5 py-1.5 text-zinc-200 hover:border-white/25 hover:bg-white/5`;
export const BTN_DANGER = `${BTN_BASE} border border-rose-500/30 px-3.5 py-1.5 text-rose-400 hover:bg-rose-500/10`;
// Tiny inline action inside a panel header ("regenerate", "edit").
export const BTN_INLINE =
  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-zinc-500 transition-colors hover:bg-white/5 hover:text-white disabled:opacity-40';

// Text link inside prose or tables: white, underline only on hover.
export const LINK = 'underline decoration-transparent underline-offset-2 transition-colors hover:decoration-zinc-500';
