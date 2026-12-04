// All games the frontend knows. To add one: create src/games/<id>/index.tsx with `defineGame(...)` and list it here
// (see docs/adding-a-game.md). The server's /api/catalog says which of them are playable right now.
import { useEffect } from 'react'
import { create } from 'zustand'
import { getBackend } from '../api'
import type { CatalogGame, GameId } from '../protocol'
import type { GameClient } from './types'
import { shanta } from './shanta'
import { govno } from './govno'

/** Catalog order = this order. */
export const GAME_LIST: GameClient[] = [shanta, govno]
/** More than one game → show «which game» badges and per-game tabs; with one game they only repeat its name. */
export const MULTI_GAME = GAME_LIST.length > 1
export const GAMES: Record<GameId, GameClient> = Object.fromEntries(GAME_LIST.map((g) => [g.id, g]))

/** Rooms / history records from a pre-v3 server carry no game id: they are Shanta. */
export const DEFAULT_GAME_ID: GameId = 'shanta'

export function getGameClient(id: GameId | null | undefined): GameClient | null {
  return GAMES[id ?? DEFAULT_GAME_ID] ?? null
}

/** A game as the catalog shows it: client definition + what the server says about it. */
export interface CatalogEntry {
  client: GameClient
  available: boolean
  players: { min: number; max: number }
}

interface CatalogStore {
  /** null until /api/catalog answered (or failed). */
  server: CatalogGame[] | null
  failed: boolean
  load: () => Promise<void>
}

let loading: Promise<void> | null = null

export const useCatalogStore = create<CatalogStore>((set) => ({
  server: null,
  failed: false,
  load() {
    loading ??= getBackend()
      .then((b) => b.catalog())
      .then((server) => set({ server, failed: false }))
      .catch(() => set({ failed: true }))
      .finally(() => {
        loading = null
      })
    return loading
  },
}))

function merge(client: GameClient, server: CatalogGame[] | null, failed: boolean): CatalogEntry {
  const s = server?.find((g) => g.id === client.id)
  return {
    client,
    // Server unreachable / pre-v3 → trust the client list; server answered without this game → not playable yet.
    available: s ? s.available : !server || failed,
    players: s ? { min: s.min_players, max: s.max_players } : client.players,
  }
}

/** The catalog for the UI: every client game, merged with the server's view (loaded once per session). */
export function useCatalog(): { games: CatalogEntry[]; loaded: boolean } {
  const server = useCatalogStore((s) => s.server)
  const failed = useCatalogStore((s) => s.failed)
  useEffect(() => {
    if (server === null && !failed) void useCatalogStore.getState().load()
  }, [server, failed])
  return { games: GAME_LIST.map((c) => merge(c, server, failed)), loaded: server !== null || failed }
}

export function useCatalogEntry(id: GameId): CatalogEntry | null {
  const { games } = useCatalog()
  return games.find((g) => g.client.id === id) ?? null
}
