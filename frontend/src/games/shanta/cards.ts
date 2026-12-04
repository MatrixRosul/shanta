// Shanta rule helpers on top of the shared card helpers (lib/cards.ts).
import type { CardCode, Suit } from '../../protocol'
import type { LegalPlay, ModeType, SevenMode } from './protocol'
import { MODES } from './modes'

// Mode labels/hints live in the mode registry (modes.tsx).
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
