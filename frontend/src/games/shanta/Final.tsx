import { fmtScore } from '../../lib/format'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { avatarKey } from '../../lib/avatar'
import type { ShantaRoom } from './protocol'
import { mySeatOf, useGame } from '../../store/game'
import { navigate } from '../../lib/router'
import { getBackend } from '../../api'
import { Button } from '../../components/ui/Button'
import { Avatar } from '../../components/ui/Avatar'
import { Sheet } from '../../components/ui/Sheet'
import { Scoreboard } from './Scoreboard'
import { SUIT_PATHS } from '../../components/cards/SuitIcon'
import type { Suit } from '../../protocol'

const CONFETTI = ['var(--color-accent)', 'var(--color-ava-2)', 'var(--color-ava-3)', 'var(--color-ava-4)', 'var(--color-ava-6)', 'var(--color-accent-hi)']

function Confetti() {
  const reduce = useReducedMotion()
  const pieces = useMemo(
    () =>
      Array.from({ length: 46 }, (_, i) => {
        const r = (k: number) => {
          const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453
          return x - Math.floor(x)
        }
        const kind = i % 3
        return {
          i,
          left: r(1) * 100,
          delay: r(2) * 1.6,
          dur: 3.2 + r(3) * 2.4,
          size: 8 + r(4) * 10,
          drift: (r(5) - 0.5) * 160,
          spin: (r(6) - 0.5) * 900,
          suit: (['H', 'D', 'C', 'S'] as Suit[])[i % 4],
          kind,
          color: CONFETTI[i % CONFETTI.length],
        }
      }),
    [],
  )
  if (reduce) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden>
      {pieces.map((p) => (
        <motion.div
          key={p.i}
          className="absolute -top-8"
          style={{ left: `${p.left}%` }}
          initial={{ y: -40, x: 0, rotate: 0, opacity: 0 }}
          animate={{ y: '72vh', x: p.drift, rotate: p.spin, opacity: [0, 1, 1, 0] }}
          transition={{ delay: p.delay, duration: p.dur, ease: [0.3, 0.2, 0.6, 1] }}
        >
          {p.kind === 0 ? (
            <svg width={p.size * 1.3} height={p.size * 1.3} viewBox="0 0 100 100">
              <path d={SUIT_PATHS[p.suit]} fill={p.suit === 'H' || p.suit === 'D' ? 'var(--color-suit-red-soft)' : 'var(--color-accent-hi)'} />
            </svg>
          ) : (
            <div style={{ width: p.size * 0.5, height: p.size, background: p.color, borderRadius: 2, opacity: 0.9 }} />
          )}
        </motion.div>
      ))}
    </div>
  )
}

export function FinalScreen({ room }: { room: ShantaRoom }) {
  const game = room.game
  const send = useGame((s) => s.send)
  const [scores, setScores] = useState(false)
  const isHost = room.me === room.host_id
  const mySeat = mySeatOf(room)

  // Confetti once per finished game (not on every re-render / reconnect / return to this screen).
  const confettiKey = game ? `shanta:confetti:${room.code}:${game.deals_total}:${game.seats.map((s) => s.score).join(',')}` : ''
  const [confetti] = useState(() => {
    try {
      return !!confettiKey && !sessionStorage.getItem(confettiKey)
    } catch {
      return true
    }
  })
  useEffect(() => {
    try {
      if (confettiKey) sessionStorage.setItem(confettiKey, '1')
    } catch {
      /* private mode */
    }
  }, [confettiKey])

  const standings = useMemo(() => {
    if (!game) return []
    return [...game.seats].sort((a, b) => b.score - a.score)
  }, [game])
  if (!game) return null
  const top = standings[0]?.score ?? 0
  const winners = game.winners ?? standings.filter((s) => s.score === top).map((s) => s.seat)
  const nameOf = (seat: number) => room.players.find((p) => p.seat === seat)?.name ?? `#${seat + 1}`
  const iWon = mySeat != null && winners.includes(mySeat)
  const winnerNames = winners.map(nameOf)

  return (
    <div className="felt relative min-h-dvh-safe overflow-y-auto px-safe">
      {confetti && <Confetti />}
      <div className="relative z-10 mx-auto flex min-h-dvh-safe max-w-lg flex-col justify-center px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+32px)]">
        <motion.div
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center text-xs uppercase tracking-[0.3em] text-fg-muted"
        >
          Партію завершено
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 16, delay: 0.1 }}
          className="mt-2 text-center font-display text-5xl font-black leading-tight text-accent"
        >
          {iWon ? (winners.length > 1 ? 'Нічия!' : 'Перемога!') : winners.length > 1 ? 'Нічия' : winnerNames[0]}
        </motion.h1>
        <motion.p
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 0.35 }}
          className="mt-2 text-center text-fg-muted"
        >
          {winners.length > 1
            ? `Переможці: ${winnerNames.join(', ')}`
            : iWon
              ? 'Ти найкращий за цим столом'
              : 'перемагає у цій партії'}
        </motion.p>

        <ol className="mt-8 space-y-2">
          {standings.map((s, i) => {
            const p = room.players.find((x) => x.seat === s.seat)
            const win = winners.includes(s.seat)
            return (
              <motion.li
                key={s.seat}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45 + i * 0.08, type: 'spring', stiffness: 300, damping: 26 }}
                className={`flex items-center gap-3 rounded-2xl border px-4 py-3 ${
                  win
                    ? 'border-accent/45 bg-accent/12 shadow-[0_14px_34px_-14px_var(--color-accent)]'
                    : 'border-line/10 bg-[rgb(38_40_74/0.82)] backdrop-blur-sm'
                }`}
              >
                <span className={`w-6 text-center font-display text-xl font-black ${win ? 'text-fg' : 'text-fg/60'}`}>
                  {i + 1}
                </span>
                <Avatar id={avatarKey(p, s.player_id)} name={p?.name ?? '?'} size={40} bot={p?.is_bot} />
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate font-medium">{p?.name ?? '—'}</span>
                  {s.player_id === room.me && (
                    <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent-hi">Ти</span>
                  )}
                </span>
                {win && (
                  <svg width="22" height="22" viewBox="0 0 100 100" fill="#e6c473" aria-label="Переможець">
                    <path d="M10 78 L 4 26 L 28 50 L 50 14 L 72 50 L 96 26 L 90 78 Z M10 84 H 90 V 94 H 10 Z" />
                  </svg>
                )}
                <span className={`text-xl font-bold tabular ${win ? 'text-accent-hi' : 'text-fg/85'}`}>{fmtScore(s.score)}</span>
              </motion.li>
            )
          })}
        </ol>

        <div className="mt-8 space-y-2">
          {isHost ? (
            <Button variant="primary" size="lg" className="w-full" onClick={() => send({ type: 'back_to_lobby' })}>
              Нова гра
            </Button>
          ) : (
            <div className="glass flex h-14 items-center justify-center rounded-2xl text-sm text-fg-muted">
              Хост може почати нову гру
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={() => setScores(true)}>
              Таблиця очок
            </Button>
            <Button variant="soft" onClick={() => void openInProfile(room.code)}>
              У профілі
            </Button>
          </div>
          <Button variant="ghost" className="w-full" onClick={() => navigate('/')}>
            На головну
          </Button>
        </div>
      </div>
      <Sheet open={scores} onClose={() => setScores(false)} title="Таблиця очок" wide>
        <Scoreboard game={game} players={room.players} me={room.me} />
      </Sheet>
    </div>
  )
}

/** The saved game for this room (it is stored when the match finishes), or the profile if not found yet. */
async function openInProfile(code: string) {
  try {
    const r = await (await getBackend()).myGames(5, 0, 'shanta')
    const g = r.items.find((x) => x.code.toUpperCase() === code.toUpperCase())
    navigate(g ? `/games/${encodeURIComponent(g.id)}` : '/me')
  } catch {
    navigate('/me')
  }
}
