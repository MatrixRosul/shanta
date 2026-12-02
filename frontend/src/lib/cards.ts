import type { CardCode, LegalPlay, ModeType, SevenMode, Suit } from '../protocol'
import { MODES } from '../components/modes'

export const SUITS: Suit[] = ['H', 'D', 'C', 'S']
export const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'] as const
export type Rank = (typeof RANKS)[number]

export interface ParsedCard {
  rank: Rank
  suit: Suit
}

export function parseCard(code: CardCode): ParsedCard {
  const suit = code.slice(-1) as Suit
  const rank = code.slice(0, -1) as Rank
  return { rank, suit }
}

export const isRed = (s: Suit) => s === 'H' || s === 'D'
export const isSevenOfSpades = (code: CardCode) => code === '7S'

/** Ukrainian deck indices: В(алет), Д(ама), К(ороль), Т(уз). */
export const RANK_LABEL: Record<Rank, string> = {
  '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', J: 'В', Q: 'Д', K: 'К', A: 'Т',
}

export const SUIT_NAME: Record<Suit, string> = {
  H: 'Чирва', D: 'Бубна', C: 'Хреста', S: 'Піка',
}
export const SUIT_GLYPH: Record<Suit, string> = { H: '♥︎', D: '♦︎', C: '♣︎', S: '♠︎' }

// Mode labels/hints live in the mode registry (components/modes.tsx).
export const MODE_NAME = Object.fromEntries(Object.values(MODES).map((m) => [m.id, m.label])) as Record<ModeType, string>
export const MODE_HINT = Object.fromEntries(Object.values(MODES).map((m) => [m.id, m.hint])) as Record<ModeType, string>

export const modeHasBids = (m: ModeType) => m !== 'plus' && m !== 'minus'

export function sevenLabel(mode: SevenMode | null, suit: Suit | null): { text: string; suit: Suit | null } {
  switch (mode) {
    case 'lead_high_trump':
      return { text: 'Старший козир', suit: null }
    case 'lead_high_suit':
      return { text: 'Старша', suit }
    case 'lead_low_suit':
      return { text: 'Найнижча', suit }
    case 'take':
      return { text: 'Забрати', suit: null }
    case 'dump':
      return { text: 'Злити', suit: null }
    default:
      return { text: '', suit: null }
  }
}

export function sevenHint(mode: SevenMode | null): string {
  switch (mode) {
    case 'lead_high_trump':
      return 'Усі кладуть найстарший козир — взятка твоя'
    case 'lead_high_suit':
      return 'Усі кладуть найстаршу карту масті — взятка твоя'
    case 'lead_low_suit':
      return 'Усі кладуть найнижчу карту масті — далі за звичайними правилами'
    case 'take':
      return '7♠ б’є все, навіть туза-козиря'
    case 'dump':
      return '7♠ стає найнижчою картою масті ходу'
    default:
      return ''
  }
}

export const isLegal = (code: CardCode, legal: LegalPlay[] | null) =>
  !!legal && legal.some((p) => p.card === code)

/** Deterministic pseudo-random in [-1, 1] from a string (stable card tilt). */
export function hashUnit(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 2000) / 1000 - 1
}
