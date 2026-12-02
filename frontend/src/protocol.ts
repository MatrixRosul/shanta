// Typed mirror of docs/protocol.md (v1). Keep in sync with the server.

export type Suit = 'H' | 'D' | 'C' | 'S'
/** Rank + suit, e.g. "6H", "10D", "QS", "AC". */
export type CardCode = string
export type SevenMode = 'lead_high_trump' | 'lead_high_suit' | 'lead_low_suit' | 'take' | 'dump'
export type ModeType = 'standard' | 'no_trump' | 'plus' | 'minus' | 'dark'
export type RoomStatus = 'lobby' | 'playing' | 'finished'
export type Phase = 'bidding' | 'playing' | 'trick_complete' | 'deal_complete' | 'finished'

export interface MatchConfig {
  modes: ModeType[]
  max_deal_repeats: 'once' | 'per_player'
  /** Deals in every extra mode: 1..12, or one per player. */
  extra_mode_deals: number | 'per_player'
  dark_multiplier: number
  turn_seconds: number
}

export interface PlayerInfo {
  id: string
  name: string
  seat: number
  is_bot: boolean
  connected: boolean
  /** v2: account id; null for bots. */
  user_id: string | null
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

export interface RoomState {
  code: string
  /** My player id. On the wire it may be null (`RoomStateWire`); the store never keeps such a state. */
  me: string
  host_id: string
  status: RoomStatus
  config: MatchConfig
  players: PlayerInfo[]
  game: GameView | null
  /** Server wall clock (unix ms) when this state was sent — used to correct clock skew for
   *  `turn_deadline`. Optional: older servers / the mock may omit it. */
  server_now?: number
}

/** RoomState exactly as the server sends it: `me` is null for a viewer without a seat. */
export interface RoomStateWire extends Omit<RoomState, 'me'> {
  me: string | null
}

// ---- REST ----
export interface SessionResponse {
  code: string
  player_id: string
  token: string
}

export interface RoomInfo {
  code: string
  status: RoomStatus
  player_count: number
}

// ---- Accounts & game history (v2) ----
export interface User {
  id: string
  username: string
  display_name: string
  created_at: string
}

export interface Stats {
  games_played: number
  wins: number
  best_score: number | null
  avg_score: number | null
  avg_place: number | null
}

export interface AuthResponse {
  auth_token: string
  user: User
}

export interface MeResponse {
  user: User
  stats: Stats
}

export interface GamePlayer {
  seat: number
  name: string
  user_id: string | null
  is_bot: boolean
  score: number
  place: number
  is_me: boolean
}

export interface GameSummary {
  id: string
  code: string
  started_at: string
  finished_at: string
  players_count: number
  deals_total: number
  modes: ModeType[]
  my_seat: number
  my_score: number
  my_place: number
  players: GamePlayer[]
}

export interface GameDetail extends GameSummary {
  config: MatchConfig
  schedule: { mode: ModeType; hand_size: number }[]
  history: HistoryEntry[]
}

/** GET /api/me/rooms — rooms I still have a seat in (newest activity first). */
export interface ActiveRoom {
  code: string
  status: 'lobby' | 'playing'
  players: { name: string; is_bot: boolean; user_id: string | null; connected: boolean }[]
  online: number
  /** 1-based deal number while playing. */
  deal: { index: number; total: number } | null
  score: number | null
  /** unix seconds */
  last_activity: number
}

export interface Meme {
  id: string
  caption: string
  /** `/api/memes/{id}.webp` — needs the Bearer header, so load it with fetch → blob URL. */
  url: string
}

export interface GamesPage {
  items: GameSummary[]
  total: number
}

// ---- WebSocket ----
export type ClientMessage =
  | { type: 'set_config'; config: MatchConfig }
  | { type: 'add_bot' }
  | { type: 'remove_player'; player_id: string }
  | { type: 'start' }
  | { type: 'bid'; value: number }
  | { type: 'play'; card: CardCode; seven_mode?: SevenMode | null; declared_suit?: Suit | null }
  | { type: 'react'; sticker: string }
  | { type: 'back_to_lobby' }

export type ServerMessage =
  | { type: 'state'; state: RoomStateWire }
  | { type: 'reaction'; player_id: string; sticker: string }
  | { type: 'error'; message: string }

export const ALL_MODES: ModeType[] = ['standard', 'no_trump', 'plus', 'minus', 'dark']
