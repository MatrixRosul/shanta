// The frontend contract of a game module. Every game lives in `src/games/<id>/` and exports one
// `GameClient` (built with `defineGame`) that the platform screens render through the registry —
// shared screens (home, game page, room, lobby, profile, history) never import a game's internals.
import { lazy, type ComponentType, type LazyExoticComponent } from 'react'
import type { CardCode, GameDetail, GameId, GameSummary, RoomState } from '../protocol'

/** Props of the in-room screens (table, final). `room.game` is non-null there. */
export interface RoomPartProps<G, C> {
  room: RoomState<G, C>
}

/** The host's match settings panel in the lobby. */
export interface LobbySettingsProps<C> {
  config: C
  editable: boolean
  /** Seated players right now (settings may depend on it, e.g. a deal plan). */
  players: number
  /** Desktop two-pane lobby: the panel gets the whole right pane. */
  wide?: boolean
  onChange: (config: C) => void
}

/** Cover art: tiles, the game page hero, the invite screen. Keep it cheap — it's in the entry chunk. */
export interface GameArtProps {
  /** Card width in px; the art scales from it. */
  w?: number
  /** Idle motion (a slow sway); off for small/static uses. */
  live?: boolean
  /** Play the entrance (cards fanning out). */
  intro?: boolean
  /** Hovered / focused tile: open up a little. */
  active?: boolean
}

/** A lazily loaded part of a game (its own chunk). `preload()` warms it ahead of time. */
export type LazyPart<P> = LazyExoticComponent<ComponentType<P>> & { preload: () => Promise<unknown> }

export function lazyPart<P>(load: () => Promise<{ default: ComponentType<P> }>): LazyPart<P> {
  let p: Promise<{ default: ComponentType<P> }> | null = null
  const once = () => (p ??= load())
  return Object.assign(lazy(once), { preload: once })
}

export interface GameDefinition<G, C, D extends GameDetail = GameDetail> {
  id: GameId
  title: string
  /** One line under the title. */
  tagline: string
  /** Player count limits (the server's `/api/catalog` wins when it answers). */
  players: { min: number; max: number }
  /** Short facts for chips on the tile / game page, e.g. «Колода 36 карт». */
  facts: string[]
  /** Accent colour — a theme token, e.g. `var(--color-accent)` (never a raw hex). */
  accent: string
  /** «Як грати» on the game page: a few short sentences. */
  howTo: string[]
  /** Word for one round in progress texts: «Роздача 7 з 23». */
  roundWord: string

  /** Eager (entry chunk): cover art and a tiny mark for badges. */
  Art: ComponentType<GameArtProps>
  Mark: ComponentType<{ size: number }>
  /** Optional chips on history cards (Shanta: the modes played). Eager, keep it small. */
  SummaryChips?: ComponentType<{ game: GameSummary; size?: number }>

  /** Lazy parts (code-split per game). */
  Rules: LazyPart<object>
  LobbySettings: LazyPart<LobbySettingsProps<C>>
  Table: LazyPart<RoomPartProps<G, C>>
  Final: LazyPart<RoomPartProps<G, C>>
  /** Body of the finished-game page /games/:id under the shared podium. */
  HistoryDetail: LazyPart<{ game: D }>

  /** Sync hooks for the shared room store (cheap, no imports of the lazy parts). */
  room?: {
    /** Identifies the current round; when it changes the store bumps `dealSeq` (deal animation). */
    roundKey?: (game: G) => string | number
    /** Cards that may stay selected; a selection not in here is dropped on every state. */
    selectable?: (game: G) => CardCode[]
    /** The match is over even if `status` hasn't flipped yet. */
    isFinished?: (game: G) => boolean
  }
}

/** A registered game with its types erased — what platform code works with. */
export type GameClient = GameDefinition<unknown, unknown>

/** The single place where a game's own types are erased for the registry. */
export function defineGame<G, C, D extends GameDetail = GameDetail>(def: GameDefinition<G, C, D>): GameClient {
  return def as unknown as GameClient
}
