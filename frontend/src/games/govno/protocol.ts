// Govno's part of the wire protocol (docs/protocol.md, «Говно»): match config, the in-game view and history.
// Platform-wide types (rooms, accounts, catalog, ping) live in src/protocol.ts.
import type { CardCode, GameDetail, RoomState } from '../../protocol'

export interface GovnoConfig {
  /** 0 = no timer, otherwise 5..60 s (default 10). */
  turn_seconds: number
}

export type GovnoPhase = 'playing' | 'reaction' | 'collect' | 'finished'
/** What the new top card matched the previous one by. */
export type MatchKind = 'suit' | 'rank' | 'both'
export type TakeReason = 'last' | 'false_slap'

export interface GovnoSeat {
  seat: number
  player_id: string
  card_count: number
  /** Got rid of all cards (left the game). */
  out: boolean
  /** Place when out (1 = first). */
  place: number | null
}

export interface LastTake {
  seq: number
  /** Who took the pile. */
  seat: number
  count: number
  reason: TakeReason
}

export interface GovnoView {
  phase: GovnoPhase
  /** +1 on every event (thrown card, slap, taken pile) — drives the animations. */
  seq: number
  turn_seat: number | null
  turn_deadline: number | null
  /** The pile, bottom → top (last = top card). */
  pile: CardCode[]
  /** In `reaction`: what the top card matched the previous one by. */
  match: MatchKind | null
  /** In `reaction`: seats that already slapped, in order. */
  slaps: number[]
  seats: GovnoSeat[]
  last_take: LastTake | null
  can_throw: boolean
  can_slap: boolean
  /** Per seat; in `finished`: N − place. */
  scores: number[]
  /** In `finished`: place of every seat. */
  places: number[] | null
}

/** One taken pile in the history. */
export interface GovnoTake {
  seat: number
  count: number
  reason: TakeReason
}

export type GovnoRoom = RoomState<GovnoView, GovnoConfig>
export type GovnoGameDetail = GameDetail<GovnoConfig, never, GovnoTake>

export type GovnoMessage = { type: 'throw' } | { type: 'slap' }

export const DEFAULT_GOVNO_CONFIG: GovnoConfig = { turn_seconds: 10 }
