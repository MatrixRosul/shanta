// Helpers to reference theme tokens (defined once in src/index.css @theme) from inline styles.

/** `var(--color-<name>)` */
export const tok = (name: string) => `var(--color-${name})`

/** Theme colour at `pct`% opacity. */
export const alpha = (name: string, pct: number) => `color-mix(in srgb, var(--color-${name}) ${pct}%, transparent)`

/** Any CSS colour (incl. `var(...)`) at `pct`% opacity. */
export const fade = (color: string, pct: number) => `color-mix(in srgb, ${color} ${pct}%, transparent)`

export const shadow = (name: 'card-sm' | 'card' | 'card-lg' | 'panel' | 'glow') => `var(--shadow-${name})`

/** Card corner radius as a fraction of card width. */
export const CARD_RADIUS = 0.11
