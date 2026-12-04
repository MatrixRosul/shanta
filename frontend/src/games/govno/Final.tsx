// End of a Govno match: places from first out to the loser; the loser's row gets a playful wobble and a hand.
import { motion, useReducedMotion } from 'motion/react'
import { useMemo } from 'react'
import type { GovnoRoom } from './protocol'
import { mySeatOf, useGame } from '../../store/game'
import { avatarKey } from '../../lib/avatar'
import { avatarColor } from '../../lib/format'
import { navigate } from '../../lib/router'
import { getBackend } from '../../api'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { GovnoArt, Palm } from './Art'

export default function GovnoFinal({ room }: { room: GovnoRoom }) {
  const game = room.game
  const send = useGame((s) => s.send)
  const reduce = useReducedMotion()
  const isHost = room.me === room.host_id
  const mySeat = mySeatOf(room)

  const rows = useMemo(() => {
    if (!game) return []
    const n = game.seats.length
    return game.seats
      .map((s) => ({ ...s, place: game.places?.[s.seat] ?? s.place ?? n, score: game.scores[s.seat] ?? 0 }))
      .sort((a, b) => a.place - b.place || a.seat - b.seat)
  }, [game])
  if (!game) return null
  const n = rows.length
  const loser = rows[n - 1]
  const first = rows[0]
  const nameOf = (seat: number) => room.players.find((p) => p.seat === seat)?.name ?? `#${seat + 1}`
  const myPlace = rows.find((r) => r.seat === mySeat)?.place
  const iWon = myPlace === 1
  const iLost = loser != null && loser.seat === mySeat

  return (
    <div className="felt relative min-h-dvh-safe overflow-y-auto px-safe">
      <div className="relative z-10 mx-auto flex min-h-dvh-safe max-w-lg flex-col justify-center px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+24px)]">
        <div className="pointer-events-none mb-4" aria-hidden>
          <GovnoArt w={58} intro live={!reduce} />
        </div>
        <motion.div initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="text-center text-xs uppercase tracking-[0.3em] text-fg-muted">
          Партію завершено
        </motion.div>
        <motion.h1
          initial={{ opacity: 0, scale: 0.8 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ type: 'spring', stiffness: 200, damping: 16, delay: 0.1 }}
          className={`mt-2 text-center font-display text-5xl font-black leading-tight ${iLost ? 'text-loss' : 'text-accent'}`}
        >
          {iWon ? 'Перемога!' : iLost ? 'Програш' : nameOf(first.seat)}
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-2 text-center text-fg-muted">
          {iWon ? 'Ти першим позбувся карт' : iLost ? 'Карти лишилися в тебе останнім' : 'першим позбувся карт'}
        </motion.p>

        <ol className="mt-7 space-y-2">
          {rows.map((r, i) => {
            const p = room.players.find((x) => x.seat === r.seat)
            const lost = r.seat === loser.seat
            const win = r.place === 1
            const key = avatarKey(p, r.player_id)
            return (
              <motion.li
                key={r.seat}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.45 + i * 0.08, type: 'spring', stiffness: 300, damping: 26 }}
                className={`relative flex items-center gap-3 rounded-2xl border px-4 py-3 ${
                  win
                    ? 'border-accent/45 bg-accent/12 shadow-[0_14px_34px_-14px_var(--color-accent)]'
                    : lost
                      ? 'border-loss/40 bg-loss/10'
                      : 'border-line/10 bg-surface/80 backdrop-blur-sm'
                }`}
              >
                <span className={`w-6 text-center font-display text-xl font-black tabular ${win ? 'text-fg' : lost ? 'text-loss' : 'text-fg/60'}`}>{r.place}</span>
                <span className="relative">
                  <Avatar id={key} name={p?.name ?? '?'} size={40} bot={p?.is_bot} />
                  {lost && (
                    // Everyone's hand on the loser: a little pile of palms landing one after another.
                    <span className="pointer-events-none absolute -right-3 -top-4" aria-hidden>
                      {rows
                        .filter((o) => o.seat !== r.seat)
                        .slice(0, 3)
                        .map((o, k) => (
                          <motion.span
                            key={o.seat}
                            className="absolute"
                            style={{ left: k * 7, top: k * 3 }}
                            initial={{ y: -30, opacity: 0, scale: 1.5, rotate: 160 + k * 25 }}
                            animate={{ y: 0, opacity: 1, scale: 1, rotate: 170 + k * 20 }}
                            transition={{ delay: 0.9 + i * 0.08 + k * 0.14, type: 'spring', stiffness: 700, damping: 20 }}
                          >
                            <Palm size={26} color={avatarColor(avatarKey(room.players.find((x) => x.seat === o.seat), o.player_id))} />
                          </motion.span>
                        ))}
                    </span>
                  )}
                </span>
                <span className="flex min-w-0 flex-1 items-center gap-2">
                  <span className="truncate font-medium">{p?.name ?? '—'}</span>
                  {r.player_id === room.me && <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent-hi">Ти</span>}
                </span>
                {lost ? (
                  <motion.span
                    className="shrink-0 rounded-full bg-loss/20 px-2.5 py-1 text-xs font-black uppercase tracking-wide text-loss"
                    animate={reduce ? undefined : { rotate: [0, -6, 6, -4, 0] }}
                    transition={{ delay: 1.4, duration: 0.6, repeat: Infinity, repeatDelay: 2.4 }}
                  >
                    програв
                  </motion.span>
                ) : (
                  <span className={`text-lg font-bold tabular ${win ? 'text-accent-hi' : 'text-fg/80'}`} title="Очки">
                    {r.score}
                  </span>
                )}
              </motion.li>
            )
          })}
        </ol>

        <div className="mt-8 space-y-2">
          {isHost ? (
            <Button variant="primary" size="lg" className="w-full" onClick={() => send({ type: 'back_to_lobby' })}>
              Ще раз
            </Button>
          ) : (
            <div className="glass flex h-14 items-center justify-center rounded-2xl text-sm text-fg-muted">Хост може почати нову гру</div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="soft" onClick={() => void openInProfile(room.code)}>
              У профілі
            </Button>
            <Button variant="ghost" onClick={() => navigate('/')}>
              На головну
            </Button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** The saved game for this room (stored when the match finishes), or the profile if not found yet. */
async function openInProfile(code: string) {
  try {
    const r = await (await getBackend()).myGames(5, 0, 'govno')
    const g = r.items.find((x) => x.code.toUpperCase() === code.toUpperCase())
    navigate(g ? `/games/${encodeURIComponent(g.id)}` : '/me')
  } catch {
    navigate('/me')
  }
}
