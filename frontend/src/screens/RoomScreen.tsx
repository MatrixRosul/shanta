import { motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, getBackend } from '../api'
import { navigate } from '../lib/router'
import { loadSession, saveSession, type StoredSession } from '../lib/session'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { Button } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { HeroFan } from '../components/ui/HeroFan'
import { PlayingCard } from '../components/cards/PlayingCard'
import { Lobby } from './Lobby'
import { GameScreen } from './Game'
import { FinalScreen } from './Final'

export function RoomScreen({ code }: { code: string }) {
  const [session, setSession] = useState<StoredSession | null>(() => loadSession(code))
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

  if (!session) return <JoinForm code={code} onJoined={setSession} />
  if (!room) return <Splash />
  if (room.status === 'lobby' || !room.game) return <Lobby room={room} />
  if (room.status === 'finished' || room.game.phase === 'finished') return <FinalScreen room={room} />
  return <GameScreen room={room} />
}

function Splash() {
  return (
    <div className="felt grid h-dvh-safe place-items-center">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
        <motion.div animate={{ opacity: [0.5, 1, 0.5] }} transition={{ repeat: Infinity, duration: 1.8 }}>
          <Logo size={44} />
        </motion.div>
      </motion.div>
    </div>
  )
}

function JoinForm({ code, onJoined }: { code: string; onJoined: (s: StoredSession) => void }) {
  const user = useAuth((s) => s.user)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<null | { status: string; player_count: number }>(null)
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

  if (missing) return <RoomGone code={code} />

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe max-w-md flex-col justify-center px-5 py-[calc(env(safe-area-inset-top)+24px)]">
        <HeroFan w={62} />
        <Logo size={48} />
        <div className="glass mt-8 rounded-panel p-5">
          <div className="mb-5 text-center">
            <div className="text-xs uppercase tracking-[0.2em] text-fg/45">Запрошення до гри</div>
            <div className="mt-1 font-display font-black tabular text-3xl tracking-[0.3em] text-accent-hi">{code}</div>
            <div className="mt-1 min-h-5 text-sm text-fg/50">
              {error
                  ? <span className="text-loss">{error}</span>
                  : busy
                    ? 'Приєднуємось…'
                    : info
                      ? info.status === 'lobby'
                        ? `У кімнаті: ${info.player_count} з 6`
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

/** The room is gone (expired after 6 h idle, everyone left, or the server restarted). */
function RoomGone({ code }: { code: string }) {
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
          <div className="font-display tabular text-sm font-black tracking-[0.3em] text-fg/40 line-through decoration-accent/50">{code}</div>
          <h1 className="mt-2 font-display text-2xl font-black text-fg">Цієї гри вже немає</h1>
          <p className="mt-2 text-sm leading-relaxed text-fg-muted">Кімнати живуть 6 год без активності. Завершені партії зберігаються у твоєму профілі.</p>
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
