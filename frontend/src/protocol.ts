// Typed mirror of docs/protocol.md (v3 — card games platform). Keep in sync with the server.
// Platform-wide types only; each game keeps its own part next to its code (e.g. games/shanta/protocol.ts).

/** Id of a game module: "shanta" (more later). Backend: backend/games/<id>/, frontend: src/games/<id>/. */
export type GameId = string

export type Suit = 'H' | 'D' | 'C' | 'S'
/** Rank + suit, e.g. "6H", "10D", "QS", "AC". */
export type CardCode = string
export type RoomStatus = 'lobby' | 'playing' | 'finished'

export interface PlayerInfo {
  id: string
  name: string
  seat: number
  is_bot: boolean
  connected: boolean
  /** v2: account id; null for bots. */
  user_id: string | null
}

/**
 * A room. `G` (the in-game view) and `C` (match config) depend on `game_id`; platform code leaves them
 * `unknown`, each game narrows them (Shanta: `ShantaRoom`).
 */
export interface RoomState<G = unknown, C = unknown> {
  code: string
  /** v3: which game the room plays (never changes). */
  game_id: GameId
  /** My player id. On the wire it may be null (`RoomStateWire`); the store never keeps such a state. */
  me: string
  host_id: string
  status: RoomStatus
  config: C
  players: PlayerInfo[]
  /** null in the lobby. */
  game: G | null
  /** Server wall clock (unix ms) when this state was sent — used to correct clock skew for
   *  `turn_deadline`. Optional: older servers / the mock may omit it. */
  server_now?: number
}

/** RoomState exactly as the server sends it: `me` is null for a viewer without a seat;
 *  `game_id` may be missing on a pre-v3 server (→ "shanta"). */
export interface RoomStateWire extends Omit<RoomState, 'me' | 'game_id'> {
  me: string | null
  game_id?: GameId
}

// ---- REST ----
export interface SessionResponse {
  code: string
  player_id: string
  token: string
  /** v3: returned by `POST /api/rooms`. */
  game_id?: GameId
}

export interface RoomInfo {
  code: string
  game_id: GameId
  status: RoomStatus
  player_count: number
  max_players: number
}

/** GET /api/catalog */
export interface CatalogGame {
  id: GameId
  title: string
  tagline: string
  min_players: number
  max_players: number
  /** false — «скоро»: a room can't be created yet (409). */
  available: boolean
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
  /** All games together. */
  stats: Stats
  /** v3: per game; a game I never played may be missing. */
  stats_by_game: Record<GameId, Stats>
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
  /** v3: which game this was. */
  game_id: GameId
  code: string
  started_at: string
  finished_at: string
  players_count: number
  deals_total: number
  /** Game-defined summary tags (Shanta: the modes played). */
  modes: string[]
  my_seat: number
  my_score: number
  my_place: number
  players: GamePlayer[]
}

/** GET /api/games/{id}. `config`, `schedule`, `history` are defined by the game (`game_id`). */
export interface GameDetail<C = unknown, S = unknown, H = unknown> extends GameSummary {
  config: C
  schedule: S[]
  history: H[]
}

/** GET /api/me/rooms — rooms I still have a seat in (newest activity first). */
export interface ActiveRoom {
  code: string
  /** v3 */
  game_id: GameId
  status: 'lobby' | 'playing'
  players: { name: string; is_bot: boolean; user_id: string | null; connected: boolean }[]
  online: number
  /** 1-based round (Shanta: deal) number while playing. */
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
/** Handled by the platform for every game. */
export type PlatformMessage =
  | { type: 'set_config'; config: unknown }
  | { type: 'add_bot' }
  | { type: 'remove_player'; player_id: string }
  | { type: 'start' }
  | { type: 'react'; sticker: string }
  | { type: 'back_to_lobby' }
  /** Platform latency probe: the answer to the server's `ping`, echoing its `t` (docs/protocol.md, «Пінг»). */
  | { type: 'pong'; t: number }

/** Any other `type` is routed to the room's game module (Shanta: `bid`, `play`). */
export type GameMessage = { type: string } & Record<string, unknown>

export type ClientMessage = PlatformMessage | GameMessage

export type ServerMessage =
  | { type: 'state'; state: RoomStateWire }
  | { type: 'reaction'; player_id: string; sticker: string }
  | { type: 'error'; message: string }
  /** Platform latency probe (~every 3 s). The socket answers it at once; it never reaches the store. */
  | { type: 'ping'; t: number }
