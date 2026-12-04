// Shared card helpers (36-card deck 6..A, Ukrainian indices). Game rules live in each game's folder.
import type { CardCode, Suit } from '../protocol'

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

/** Ukrainian deck indices: В(алет), Д(ама), К(ороль), Т(уз). */
export const RANK_LABEL: Record<Rank, string> = {
  '6': '6', '7': '7', '8': '8', '9': '9', '10': '10', J: 'В', Q: 'Д', K: 'К', A: 'Т',
}

export const SUIT_NAME: Record<Suit, string> = {
  H: 'Чирва', D: 'Бубна', C: 'Хреста', S: 'Піка',
}
export const SUIT_GLYPH: Record<Suit, string> = { H: '♥︎', D: '♦︎', C: '♣︎', S: '♠︎' }

/** Deterministic pseudo-random in [-1, 1] from a string (stable card tilt). */
export function hashUnit(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 2000) / 1000 - 1
}
