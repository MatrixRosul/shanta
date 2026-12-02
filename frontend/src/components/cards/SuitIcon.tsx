import type { CSSProperties } from 'react'
import type { Suit } from '../../protocol'
import { isRed } from '../../lib/cards'

export const SUIT_PATHS: Record<Suit, string> = {
  H: 'M50 90 C 22 68, 4 50, 4 30 C 4 14, 16 4, 30 4 C 40 4, 47 10, 50 18 C 53 10, 60 4, 70 4 C 84 4, 96 14, 96 30 C 96 50, 78 68, 50 90 Z',
  D: 'M50 2 Q 66 30 88 50 Q 66 70 50 98 Q 34 70 12 50 Q 34 30 50 2 Z',
  S: 'M50 4 C 60 22, 95 38, 95 61 C 95 75, 84 83, 72 83 C 63 83, 57 79, 53 73 C 54 83, 59 91, 67 96 L 33 96 C 41 91, 46 83, 47 73 C 43 79, 37 83, 28 83 C 16 83, 5 75, 5 61 C 5 38, 40 22, 50 4 Z',
  C: 'M50 6 a 20 20 0 0 1 17 30.5 a 20 20 0 1 1 -12 33 C 56 82, 60 90, 67 96 L 33 96 C 40 90, 44 82, 45 69.5 a 20 20 0 1 1 -12 -33 A 20 20 0 0 1 50 6 Z',
}

export const suitColor = (s: Suit) => (isRed(s) ? 'var(--color-suit-red)' : 'var(--color-suit-black)')
/** Suit colours tuned for dark UI backgrounds. */
export const suitColorOnDark = (s: Suit) => (isRed(s) ? 'var(--color-suit-red-soft)' : 'var(--color-suit-black-soft)')

interface Props {
  suit: Suit
  size?: number | string
  color?: string
  className?: string
  style?: CSSProperties
  onDark?: boolean
  title?: string
}

export function SuitIcon({ suit, size = '1em', color, className, style, onDark, title }: Props) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      style={{ display: 'inline-block', flex: 'none', ...style }}
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
    >
      {title && <title>{title}</title>}
      <path d={SUIT_PATHS[suit]} fill={color ?? (onDark ? suitColorOnDark(suit) : suitColor(suit))} />
    </svg>
  )
}
