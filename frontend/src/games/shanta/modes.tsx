// Mode registry — the single place for everything about the 5 match modes: label, short letter, tint, hint and icon.
// Icons are drawn on a 24px grid with one stroke weight and rounded caps/joins; they inherit `currentColor`
// and use an amber accent (pass `accent={false}` for a monochrome icon).
import type { ReactNode } from 'react'
import type { ModeType } from './protocol'

export interface ModeDef {
  id: ModeType
  label: string
  /** Short glyph for compact lists (roadmap, history). Empty for Стандарт — it shows the card count. */
  letter: string
  /** Theme token used to tint this mode (roadmap groups, chips). */
  tint: string
  hint: string
  /** Icon body; `a` = accent colour. */
  draw: (a: string) => ReactNode
}

const S = 1.9 // stroke weight

export const MODES: Record<ModeType, ModeDef> = {
  standard: {
    id: 'standard',
    label: 'Стандарт',
    letter: '',
    tint: 'var(--color-accent)',
    hint: 'Замовляй і бери рівно стільки',
    // staircase 1 → X → 1
    draw: (a) => (
      <>
        <path d="M3 19.5h3.5v-4.5h3v-4.5h5v4.5h3v4.5H21" />
        <circle cx="12" cy="5.5" r="1.9" fill={a} stroke={a} strokeWidth={1.2} />
      </>
    ),
  },
  no_trump: {
    id: 'no_trump',
    label: 'Безкозирка',
    letter: 'Б',
    tint: 'var(--color-ava-6)',
    hint: 'Без козиря',
    // a card with a spade, crossed out
    draw: (a) => (
      <>
        <rect x="5.5" y="3.5" width="13" height="17" rx="3" />
        <path d="M12 8.3c1.2 1.6 3.2 2.6 3.2 4.4a1.8 1.8 0 0 1-3.2 1.1 1.8 1.8 0 0 1-3.2-1.1c0-1.8 2-2.8 3.2-4.4z" fill="currentColor" strokeWidth={1.2} />
        <path d="M3.5 21 20.5 3" stroke={a} strokeWidth={S + 0.5} />
      </>
    ),
  },
  plus: {
    id: 'plus',
    label: 'Плюса',
    letter: '+',
    tint: 'var(--color-win)',
    hint: 'Кожна взятка +10, без взяток −50',
    // stacked tricks + plus badge
    draw: (a) => (
      <>
        <rect x="3" y="6.5" width="10" height="13.5" rx="2.4" />
        <path d="M6.5 6.5V5.4A2.4 2.4 0 0 1 8.9 3h4.7a2.4 2.4 0 0 1 2.4 2.4v1.6" />
        <circle cx="17" cy="16" r="5" fill={a} stroke={a} />
        <path d="M17 13.6v4.8M14.6 16h4.8" stroke="var(--color-accent-fg)" strokeWidth={2} />
      </>
    ),
  },
  minus: {
    id: 'minus',
    label: 'Мінуса',
    letter: '−',
    tint: 'var(--color-loss)',
    hint: 'Кожна взятка −10, без взяток +50',
    // an empty (dashed) trick + minus badge
    draw: (a) => (
      <>
        <rect x="3" y="4" width="11" height="15" rx="2.6" strokeDasharray="3.2 2.6" />
        <circle cx="17" cy="16" r="5" fill={a} stroke={a} />
        <path d="M14.6 16h4.8" stroke="var(--color-accent-fg)" strokeWidth={2} />
      </>
    ),
  },
  dark: {
    id: 'dark',
    label: 'Тьомка',
    letter: 'Т',
    tint: 'var(--color-ava-2)',
    hint: 'Замовлення наосліп, очки ×',
    // crescent moon + closed eye, two little stars = ×2
    draw: (a) => (
      <>
        <path d="M15.5 3.6A8.5 8.5 0 1 0 20.4 15 6.8 6.8 0 0 1 15.5 3.6z" />
        <path d="M7.6 13.2q2.4 2 4.8 0M8.4 14.6l-.7 1.2M11.6 14.6l.7 1.2" strokeWidth={1.6} />
        <path d="M19 4.2l.5 1.2 1.2.5-1.2.5-.5 1.2-.5-1.2-1.2-.5 1.2-.5z" fill={a} stroke={a} strokeWidth={1} />
        <path d="M21.3 9l.35.8.8.35-.8.35-.35.8-.35-.8-.8-.35.8-.35z" fill={a} stroke={a} strokeWidth={0.8} />
      </>
    ),
  },
}

export const MODE_LIST: ModeDef[] = Object.values(MODES)

export function ModeIcon({
  mode,
  size = 20,
  accent = true,
  className,
  title,
}: {
  mode: ModeType
  size?: number
  accent?: boolean
  className?: string
  title?: string
}) {
  const a = accent ? 'var(--color-accent)' : 'currentColor'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={S}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      style={{ flexShrink: 0 }}
    >
      {MODES[mode].draw(a)}
    </svg>
  )
}

/** The modes of a match as tinted icons (history cards, game detail). */
export function ModeIcons({ modes, size = 16 }: { modes: ModeType[]; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      {modes.map((m) => (
        <span key={m} className="grid place-items-center rounded-md p-[3px]" style={{ color: MODES[m].tint, background: `color-mix(in srgb, ${MODES[m].tint} 12%, transparent)` }} title={MODES[m].label}>
          <ModeIcon mode={m} size={size} title={MODES[m].label} />
        </span>
      ))}
    </span>
  )
}
