import { create } from 'zustand'
import { getBackend, type Connection, type ConnectionStatus } from '../api'
import type { CardCode, ClientMessage, RoomState, ServerMessage } from '../protocol'
import { clearSession, type StoredSession } from '../lib/session'
import { syncServerClock } from '../lib/clock'
import { DEFAULT_GAME_ID, getGameClient } from '../games/registry'

export interface Toast {
  id: number
  text: string
  kind: 'error' | 'info' | 'success'
}

export interface Reaction {
  id: number
  playerId: string
  sticker: string
}

/** Screen-space origin of a card I just played (for the flight animation). */
export interface PlayOrigin {
  card: CardCode
  x: number
  y: number
  rotate: number
  at: number
}

interface GameStore {
  code: string | null
  session: StoredSession | null
  room: RoomState | null
  status: ConnectionStatus | 'idle'
  fatal: null | 'invalid_session' | 'removed'
  toasts: Toast[]
  reactions: Reaction[]
  /** Increments every time a new round (Shanta: deal) starts while we are watching (drives the deal animation);
   *  the game's `room.roundKey` hook says what a round is. */
  dealSeq: number
  dealStartedAt: number
  selected: CardCode | null
  playOrigin: PlayOrigin | null

  connect: (code: string, session: StoredSession) => Promise<void>
  disconnect: () => void
  send: (msg: ClientMessage) => void
  toast: (text: string, kind?: Toast['kind']) => void
  dismissToast: (id: number) => void
  dropReaction: (id: number) => void
  select: (card: CardCode | null) => void
  setPlayOrigin: (o: PlayOrigin | null) => void
}

let conn: Connection | null = null
let connGen = 0
let seq = 1
/** Auto-dismiss timers per toast id (cleared on manual dismiss). */
const toastTimers = new Map<number, ReturnType<typeof setTimeout>>()

export const useGame = create<GameStore>((set, get) => ({
  code: null,
  session: null,
  room: null,
  status: 'idle',
  fatal: null,
  toasts: [],
  reactions: [],
  dealSeq: 0,
  dealStartedAt: 0,
  selected: null,
  playOrigin: null,

  async connect(code, session) {
    const cur = get()
    if (conn && cur.code === code && cur.session?.token === session.token) return
    conn?.close()
    conn = null
    const gen = ++connGen
    set({ code, session, room: null, status: 'connecting', fatal: null, selected: null, playOrigin: null })
    const backend = await getBackend()
    if (gen !== connGen) return
    conn = backend.connect(code, session.token, {
      onStatus: (status) => set({ status }),
      onFatal: (reason) => {
        clearSession(code)
        conn = null
        set({ fatal: reason })
      },
      onMessage: (msg) => handleMessage(msg),
    })
  },

  disconnect() {
    connGen++
    conn?.close()
    conn = null
    set({ code: null, session: null, room: null, status: 'idle', fatal: null, selected: null })
  },

  send(msg) {
    if (!conn || !conn.send(msg)) get().toast('Немає з’єднання — повторіть, коли підключимось', 'error')
  },

  toast(text, kind = 'error') {
    const id = seq++
    const dropped = get().toasts.slice(0, -2)
    for (const t of dropped) clearToastTimer(t.id)
    set((s) => ({ toasts: [...s.toasts.slice(-2), { id, text, kind }] }))
    toastTimers.set(
      id,
      setTimeout(() => get().dismissToast(id), kind === 'error' ? 4200 : 2600),
    )
  },
  dismissToast: (id) => {
    clearToastTimer(id)
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }))
  },
  dropReaction: (id) => set((s) => ({ reactions: s.reactions.filter((r) => r.id !== id) })),
  select: (card) => set({ selected: card }),
  setPlayOrigin: (o) => set({ playOrigin: o }),
}))

function clearToastTimer(id: number) {
  const t = toastTimers.get(id)
  if (t !== undefined) clearTimeout(t)
  toastTimers.delete(id)
}

function handleMessage(msg: ServerMessage) {
  const s = useGame.getState()
  switch (msg.type) {
    case 'state': {
      syncServerClock(msg.state.server_now)
      const wire = msg.state
      // A state without my seat is not addressed to a player — nothing to render.
      if (wire.me === null) break
      const prev = s.room
      const next: RoomState = { ...wire, me: wire.me, game_id: wire.game_id ?? DEFAULT_GAME_ID }
      // Game-specific bits of the UI state come from the game's sync hooks (registry, no lazy chunks).
      const hooks = getGameClient(next.game_id)?.room
      let dealSeq = s.dealSeq
      let dealStartedAt = s.dealStartedAt
      if (prev && next.game && hooks?.roundKey) {
        if (!prev.game || hooks.roundKey(prev.game) !== hooks.roundKey(next.game)) {
          dealSeq++
          dealStartedAt = Date.now()
        }
      }
      // Drop a stale selection if the card left my hand or it's no longer my move.
      let selected = s.selected
      if (selected && (!next.game || !(hooks?.selectable?.(next.game) ?? []).includes(selected))) selected = null
      useGame.setState({ room: next, dealSeq, dealStartedAt, selected })
      break
    }
    case 'reaction': {
      const id = seq++
      useGame.setState((st) => ({ reactions: [...st.reactions.slice(-12), { id, playerId: msg.player_id, sticker: msg.sticker }] }))
      break
    }
    case 'error':
      s.toast(msg.message, 'error')
      break
  }
}

// ---- selectors / derived helpers ----
export function mySeatOf(room: RoomState | null): number | null {
  if (!room) return null
  return room.players.find((p) => p.id === room.me)?.seat ?? null
}
