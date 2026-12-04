import { AnimatePresence, motion } from 'motion/react'
import { Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, getBackend } from '../api'
import { navigate } from '../lib/router'
import { loadSession, saveSession, type StoredSession } from '../lib/session'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { Button } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { PlayingCard } from '../components/cards/PlayingCard'
import { Lobby } from './Lobby'
import { GameSkeleton } from '../components/table/TableSkeleton'
import { getGameClient } from '../games/registry'
import { PLATFORM_NAME } from '../lib/brand'
import type { RoomInfo } from '../protocol'

export function RoomScreen({ code }: { code: string }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession(code))
  // We had a seat here before → a 404 means the room expired, not a mistyped code.
  const [known] = useState(() => session != null)
  const connect = useGame((s) => s.connect)
  const disconnect = useGame((s) => s.disconnect)
  const fatal = useGame((s) => s.fatal)
  const room = useGame((s) => s.room)
  const toast = useGame((s) => s.toast)

  useEffect(() => {
    if (session) void connect(code, session)
  }, [code, session, connect])

  useEffect(() => () => disconnect(), [disconnect])

  useEffect(() => {
    if (!fatal) return
    if (fatal === 'removed') {
      toast('Хост прибрав тебе з кімнати', 'info')
      navigate('/', true)
    } else {
      // Stale session: the join form rejoins at once (same seat) or explains that the room is gone.
      setSession(null)
    }
  }, [fatal, toast])

  const game = room ? getGameClient(room.game_id) : null

  // Tab title: the game's name in a room (the turn-attention title builds on it).
  const title = game ? `${game.title} · ${code}` : PLATFORM_NAME
  useEffect(() => {
    document.title = title
    return () => {
      document.title = PLATFORM_NAME
    }
  }, [title])

  // Warm the game's chunks as soon as we know the game (e.g. from an invite link), so the lobby
  // settings appear with the lobby and «Почати гру» doesn't wait for the table.
  const inLobby = room?.status === 'lobby'
  useEffect(() => {
    if (!game || !inLobby) return
    void game.LobbySettings.preload()
    void game.Table.preload()
  }, [game, inLobby])

  if (!session) return <JoinForm code={code} known={known} onJoined={setSession} />
  if (!room) return <GameSkeleton />
  if (!game) return <UnsupportedGame id={room.game_id} />
  if (room.status === 'lobby' || !room.game) return <Lobby room={room} game={game} />
  const finished = room.status === 'finished' || !!game.room?.isFinished?.(room.game)
  return (
    <Suspense fallback={<GameSkeleton />}>{finished ? <game.Final room={room} /> : <game.Table room={room} />}</Suspense>
  )
}

function JoinForm({ code, known, onJoined }: { code: string; known: boolean; onJoined: (s: StoredSession) => void }) {
  const user = useAuth((s) => s.user)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<RoomInfo | null>(null)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tried = useRef(false)

  const join = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const be = await getBackend()
      const r = await be.joinRoom(code)
      const s = { player_id: r.player_id, token: r.token, name: user?.display_name ?? '' }
      saveSession(r.code, s)
      onJoined(s)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      if (err instanceof ApiError && err.status === 404) setMissing(true)
      else setError(err instanceof ApiError ? err.message : 'Не вдалося приєднатися')
    } finally {
      setBusy(false)
    }
  }, [code, onJoined, user])

  useEffect(() => {
    let alive = true
    getBackend()
      .then((b) => b.getRoom(code))
      .then((r) => alive && setInfo(r))
      .catch((e) => alive && e instanceof ApiError && e.status === 404 && setMissing(true))
    return () => {
      alive = false
    }
  }, [code])

  // An invite link joins straight away (the server returns the existing session if we are already in).
  useEffect(() => {
    if (tried.current || missing) return
    tried.current = true
    void join()
  }, [join, missing])

  if (missing) return <RoomGone code={code} known={known} />
  const game = info ? getGameClient(info.game_id) : null

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe max-w-md flex-col justify-center px-5 py-[calc(env(safe-area-inset-top)+24px)]">
        {/* The room's game shows up once /api/rooms/{code} answers; the space is reserved so nothing jumps. */}
        <div style={{ height: 62 * 1.75 }}>{game && <game.Art w={62} />}</div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={game?.id ?? '-'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}>
            <Logo size={48} title={game?.title ?? PLATFORM_NAME} />
          </motion.div>
        </AnimatePresence>
        <div className="glass mt-8 rounded-panel p-5">
          <div className="mb-5 text-center">
            <div className="text-xs uppercase tracking-[0.2em] text-fg/60">Запрошення до гри</div>
            <div className="mt-1 font-display font-black tabular text-3xl tracking-[0.3em] text-accent-hi">{code}</div>
            <div className="mt-1 min-h-5 text-sm text-fg-muted">
              {error
                  ? <span className="text-loss">{error}</span>
                  : busy
                    ? 'Приєднуємось…'
                    : info
                      ? info.status === 'lobby'
                        ? `У кімнаті: ${info.player_count} з ${info.max_players}`
                        : 'Гра вже йде'
                      : ''}
            </div>
          </div>
          <Button type="button" variant="primary" size="lg" className="w-full" disabled={busy} onClick={() => void join()}>
            {busy ? 'Приєднуємось…' : `Приєднатися як ${user?.display_name ?? ''}`}
          </Button>
          <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate('/')}>
            На головну
          </Button>
        </div>
      </div>
    </div>
  )
}

/**
 * 404 for the room. `known` (we had a seat here) → it expired / the server restarted;
 * otherwise most likely a mistyped or stale invite code.
 */
function RoomGone({ code, known }: { code: string; known: boolean }) {
  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe max-w-md flex-col items-center justify-center px-5 py-[calc(env(safe-area-inset-top)+24px)] text-center">
        <motion.div
          className="relative mb-6"
          style={{ width: 150, height: 120 }}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 20 }}
        >
          {(['AH', '7S', 'KD'] as const).map((c, i) => (
            <motion.div
              key={c}
              className="absolute left-1/2 top-0"
              style={{ marginLeft: -32, transformOrigin: '50% 150%' }}
              initial={{ rotate: 0, opacity: 0 }}
              animate={{ rotate: (i - 1) * 16, opacity: i === 1 ? 0.95 : 0.4, y: i === 1 ? 0 : 6 }}
              transition={{ delay: 0.15 + i * 0.08, type: 'spring', stiffness: 160, damping: 16 }}
            >
              <PlayingCard card={c} w={64} faceUp={i === 1} shadow="lg" />
            </motion.div>
          ))}
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="glass w-full rounded-panel p-6">
          <div className="inline-flex items-center gap-2 rounded-full bg-night/35 px-3.5 py-1.5">
            <span className="text-xs text-fg-muted">код</span>
            <span
              className={`font-display text-lg font-black tabular tracking-[0.25em] text-fg/85 ${known ? 'line-through decoration-loss/80 decoration-2' : ''}`}
            >
              {code}
            </span>
          </div>
          <h1 className="mt-3 font-display text-2xl font-black text-fg">{known ? 'Цієї гри вже немає' : 'Кімнату не знайдено'}</h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">
            {known
              ? 'Кімната закрилася: вона живе 6 год без активності. Якщо партію дограли — вона є у твоєму профілі.'
              : 'Перевір код — можливо, в ньому помилка. Або попроси друзів надіслати нове посилання: кімнати закриваються через 6 год без активності.'}
          </p>
          <Button type="button" variant="primary" size="lg" className="mt-5 w-full" onClick={() => navigate('/', true)}>
            На головну
          </Button>
          <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate('/me')}>
            Мої ігри
          </Button>
        </motion.div>
      </div>
    </div>
  )
}

/** The room plays a game this build doesn't know (the server is newer than the cached app). */
function UnsupportedGame({ id }: { id: string }) {
  return (
    <div className="felt grid min-h-dvh-safe place-items-center px-safe">
      <div className="glass mx-5 max-w-md rounded-panel p-6 text-center">
        <h1 className="font-display text-2xl font-black text-fg">Невідома гра</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          Ця кімната грає в «{id}», а твоя версія застосунку її ще не знає. Онови сторінку — і повертайся.
        </p>
        <Button type="button" variant="primary" size="lg" className="mt-5 w-full" onClick={() => location.reload()}>
          Оновити
        </Button>
        <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate('/', true)}>
          На головну
        </Button>
      </div>
    </div>
  )
}
