// Shanta's part of the wire protocol (docs/protocol.md, «Шанта»): match config, the in-game view and history.
// Platform-wide types (rooms, accounts, catalog) live in src/protocol.ts.
import type { CardCode, GameDetail, RoomState, Suit } from '../../protocol'

export type SevenMode = 'lead_high_trump' | 'lead_high_suit' | 'lead_low_suit' | 'take' | 'dump'
export type ModeType = 'standard' | 'no_trump' | 'plus' | 'minus' | 'dark'
export type Phase = 'bidding' | 'playing' | 'trick_complete' | 'deal_complete' | 'finished'

export interface MatchConfig {
  modes: ModeType[]
  max_deal_repeats: 'once' | 'per_player'
  /** Deals in every extra mode: 1..12, or one per player. */
  extra_mode_deals: number | 'per_player'
  dark_multiplier: number
  turn_seconds: number
  /** Cap on X (max cards per hand); null = all, i.e. floor(36 / N). 1–18. */
  max_cards?: number | null
}

export interface SeatView {
  seat: number
  player_id: string
  bid: number | null
  taken: number
  card_count: number
  score: number
}

export interface TrickEntry {
  seat: number
  card: CardCode
  seven_mode: SevenMode | null
  declared_suit: Suit | null
}

export interface LegalPlay {
  card: CardCode
  seven_mode: SevenMode | null
  declared_suit: Suit | null
}

export interface HistoryResult {
  seat: number
  bid: number | null
  taken: number
  points: number
  total: number
}

export interface HistoryEntry {
  deal_index: number
  mode: ModeType
  hand_size: number
  trump: Suit | null
  results: HistoryResult[]
}

export interface GameView {
  phase: Phase
  deal_index: number
  deals_total: number
  /** Whole match plan; schedule[deal_index] is the current deal. */
  schedule: { mode: ModeType; hand_size: number }[]
  mode: ModeType
  hand_size: number
  first_seat: number
  trump: Suit | null
  trump_card: CardCode | null
  turn_seat: number | null
  turn_deadline: number | null
  hand: CardCode[]
  hand_hidden: boolean
  seats: SeatView[]
  trick: TrickEntry[]
  /** Only for the viewer: their own most recent taken trick in this deal (rules §6.1.6); reset every deal. */
  my_last_trick: TrickEntry[] | null
  trick_winner_seat: number | null
  allowed_bids: number[] | null
  legal_plays: LegalPlay[] | null
  history: HistoryEntry[]
  winners: number[] | null
}

/** A room of this game, as the Shanta screens see it. */
export type ShantaRoom = RoomState<GameView, MatchConfig>

/** A finished Shanta match from the history (`GET /api/games/{id}`). */
export type ShantaGameDetail = GameDetail<MatchConfig, { mode: ModeType; hand_size: number }, HistoryEntry>

/** Shanta's in-game messages (the platform ones are in src/protocol.ts). */
export type ShantaMessage =
  | { type: 'bid'; value: number }
  | { type: 'play'; card: CardCode; seven_mode?: SevenMode | null; declared_suit?: Suit | null }

export const ALL_MODES: ModeType[] = ['standard', 'no_trump', 'plus', 'minus', 'dark']
