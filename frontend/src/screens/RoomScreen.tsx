import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent } from 'react'
import { ApiError, getBackend } from '../api'
import { navigate } from '../lib/router'
import { loadName, loadSession, saveName, saveSession, type StoredSession } from '../lib/session'
import { useGame } from '../store/game'
import { Button } from '../components/ui/Button'
import { Logo } from '../components/ui/Logo'
import { HeroFan, NameField } from './Home'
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
      toast('Сесія недійсна — приєднайся знову', 'info')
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
  const [name, setName] = useState(loadName)
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<null | { status: string; player_count: number }>(null)
  const [missing, setMissing] = useState(false)
  const toast = useGame((s) => s.toast)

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

  async function submit(e: FormEvent) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return toast('Введи ім’я', 'info')
    setBusy(true)
    try {
      saveName(n)
      const be = await getBackend()
      const r = await be.joinRoom(code, n)
      const s = { player_id: r.player_id, token: r.token, name: n }
      saveSession(r.code, s)
      onJoined(s)
    } catch (err) {
      toast(err instanceof ApiError ? err.message : 'Не вдалося приєднатися')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe max-w-md flex-col justify-center px-5 py-[calc(env(safe-area-inset-top)+24px)]">
        <HeroFan w={62} />
        <Logo size={48} />
        <form onSubmit={submit} className="glass mt-8 rounded-panel p-5">
          <div className="mb-5 text-center">
            <div className="text-xs uppercase tracking-[0.2em] text-fg/45">Запрошення до гри</div>
            <div className="mt-1 font-display font-black tabular text-3xl tracking-[0.3em] text-accent-hi">{code}</div>
            <div className="mt-1 h-5 text-sm text-fg/50">
              {missing
                ? 'Такої кімнати немає'
                : info
                  ? info.status === 'lobby'
                    ? `У кімнаті: ${info.player_count} з 6`
                    : 'Гра вже йде'
                  : ''}
            </div>
          </div>
          <NameField value={name} onChange={setName} autoFocus={!name} />
          <Button type="submit" variant="primary" size="lg" className="mt-4 w-full" disabled={busy || missing}>
            {busy ? 'Приєднуємось…' : 'Приєднатися'}
          </Button>
          <Button type="button" variant="ghost" className="mt-2 w-full" onClick={() => navigate('/')}>
            На головну
          </Button>
        </form>
      </div>
    </div>
  )
}
