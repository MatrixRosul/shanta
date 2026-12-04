import { AnimatePresence, motion } from 'motion/react'
import type { PlayerInfo } from '../../../protocol'
import type { GameView } from '../protocol'
import { ModeIcon } from '../modes'
import { MODE_NAME, modeHasBids } from '../cards'
import { CountUp } from '../../../components/ui/CountUp'
import { Avatar } from '../../../components/ui/Avatar'
import { avatarKey } from '../../../lib/avatar'

interface Props {
  game: GameView
  players: PlayerInfo[]
  me: string
}

/** Compact results card shown automatically during `deal_complete`. */
export function DealResults({ game, players, me }: Props) {
  const last = game.history[game.history.length - 1]
  const open = game.phase === 'deal_complete' && !!last
  const rows = last ? [...last.results].sort((a, b) => b.points - a.points) : []
  const bids = !!last && modeHasBids(last.mode)
  return (
    <AnimatePresence>
      {open && last && (
        <motion.div
          key={last.deal_index}
          className="absolute inset-0 z-40 grid place-items-center px-3"
          // Soft vignette (no hard edges): the seats behind the card read as "paused", the card stays the focus.
          style={{ background: 'radial-gradient(ellipse 75% 80% at 50% 50%, rgb(21 22 42 / .62) 35%, rgb(21 22 42 / .3) 70%, transparent 100%)' }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0, transition: { duration: 0.25 } }}
        >
          <motion.div
            className="sheet w-full max-w-[360px] rounded-panel p-4"
            initial={{ scale: 0.9, y: 20 }}
            animate={{ scale: 1, y: 0 }}
            exit={{ scale: 0.95, y: -10 }}
            transition={{ type: 'spring', stiffness: 360, damping: 28 }}
          >
            <div className="mb-3 text-center">
              <div className="text-[12px] uppercase tracking-[0.2em] text-fg-muted">Роздача {last.deal_index + 1}</div>
              <div className="flex items-center justify-center gap-1.5 font-display text-xl font-extrabold text-accent">
                <ModeIcon mode={last.mode} size={22} />
                {MODE_NAME[last.mode]} · {last.hand_size}
              </div>
            </div>
            <div className="mb-1 flex items-end gap-2.5 whitespace-nowrap px-2 text-[11px] font-semibold leading-tight text-fg/60" aria-hidden>
              <span className="w-7" />
              <span className="flex-1">гравець</span>
              <span className="w-16 text-center">{bids ? 'взяв / замов.' : 'взяв'}</span>
              <span className="w-12 text-right">очки</span>
              <span className="w-11 text-right">разом</span>
            </div>
            <ul className="space-y-1.5">
              {rows.map((r, i) => {
                const p = players.find((x) => x.seat === r.seat)
                const pid = game.seats.find((s) => s.seat === r.seat)?.player_id ?? String(r.seat)
                const tone = r.points > 0 ? 'text-win' : r.points < 0 ? 'text-loss' : 'text-fg-muted'
                return (
                  <motion.li
                    key={r.seat}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.15 + i * 0.07 }}
                    className={`flex items-center gap-2.5 rounded-xl px-2 py-1.5 ${pid === me ? 'bg-accent/[0.08]' : ''}`}
                  >
                    <Avatar id={avatarKey(p, pid)} name={p?.name ?? '?'} size={28} bot={p?.is_bot} />
                    <span className="min-w-0 flex-1 truncate text-sm">{p?.name ?? '—'}</span>
                    <span
                      className="w-16 text-center text-[13px] text-fg-muted tabular"
                      aria-label={bids ? `взяв ${r.taken}, замовив ${r.bid ?? '—'}` : `взяв ${r.taken}`}
                    >
                      {bids ? `${r.taken} / ${r.bid ?? '–'}` : `${r.taken}`}
                    </span>
                    <CountUp
                      value={r.points}
                      sign
                      delay={0.35 + i * 0.07}
                      className={`w-12 text-right text-base font-bold tabular ${tone}`}
                    />
                    <CountUp
                      value={r.total}
                      from={r.total - r.points}
                      delay={0.6 + i * 0.07}
                      className="w-11 text-right text-sm font-semibold text-fg/80 tabular"
                    />
                  </motion.li>
                )
              })}
            </ul>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
