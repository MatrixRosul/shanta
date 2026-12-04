import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { GameView } from '../protocol'
import { haptic } from '../../../lib/format'
import { useElementSize } from '../../../lib/hooks'
import { useEffect, useState } from 'react'

interface Props {
  game: GameView
  onBid: (v: number) => void
  /** Reports the dock's height (0 when closed) so the table can keep seats above it. */
  onHeight?: (h: number) => void
  /** Short landscape phone: smaller chips, at most 12 per row. */
  dense?: boolean
}

/**
 * Bid dock: a compact strip that rises from the hand instead of a big sheet over the table.
 * One short caption line (question · running total · forbidden number) + a row of round chips
 * that wraps to two rows on phones for long deals. The table, trick area and reactions stay visible.
 */
export function BidPanel({ game, onBid, onHeight, dense }: Props) {
  const reduce = useReducedMotion()
  const [ref, size] = useElementSize<HTMLDivElement>()
  const allowed = game.allowed_bids
  const open = game.phase === 'bidding' && allowed != null
  const options = Array.from({ length: game.hand_size + 1 }, (_, i) => i)
  const sum = game.seats.reduce((a, s) => a + (s.bid ?? 0), 0)
  const forbidden = allowed ? options.filter((v) => !allowed.includes(v)) : []
  const h = open ? size.height : 0
  useEffect(() => onHeight?.(h ? h + 6 : 0), [h, onHeight])
  // One bid per turn: lock after the first tap (double-click / double-tap) until the next state arrives.
  const [sent, setSent] = useState(false)
  useEffect(() => setSent(false), [allowed, game.turn_seat, game.deal_index])
  useEffect(() => {
    if (!sent) return
    const t = setTimeout(() => setSent(false), 2500) // the server rejected it (error, no new state) → allow a retry
    return () => clearTimeout(t)
  }, [sent])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          role="group"
          aria-label={game.hand_hidden ? 'Замовлення наосліп' : 'Скільки візьмеш?'}
          initial={{ y: 24, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 16, opacity: 0, transition: { duration: 0.16 } }}
          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
          className="absolute inset-x-0 bottom-1.5 z-40 mx-auto w-max max-w-[calc(100%-12px)] rounded-[22px] border border-line/10 bg-[rgb(28_31_62/0.78)] px-2 pb-2 pt-1.5 shadow-[0_14px_40px_-16px_rgb(0_0_0/0.7)] backdrop-blur-md"
        >
          <div className="mb-1.5 flex items-center justify-center gap-1.5 whitespace-nowrap px-1 text-[12px] leading-none">
            <span className="font-bold text-fg">{game.hand_hidden ? 'Наосліп' : 'Скільки візьмеш?'}</span>
            <span className="text-fg/40" aria-hidden>·</span>
            <span className="tabular text-fg-muted">
              замовлено <b className="font-bold text-fg/85">{sum}</b> з {game.hand_size}
            </span>
            {forbidden.length > 0 && (
              <>
                <span className="text-fg/40" aria-hidden>·</span>
                <span className="tabular text-loss" title={`Ти останній: сума замовлень не може дорівнювати ${game.hand_size}`}>
                  не {forbidden.join(', ')}
                </span>
              </>
            )}
          </div>
          <div
            className={`flex flex-wrap justify-center gap-1 ${dense ? 'max-w-[calc(12*40px)]' : 'max-w-[min(100%,calc(7*44px))] sm:max-w-none'}`}
          >
            {options.map((v, i) => {
              const ok = allowed!.includes(v)
              return (
                <motion.button
                  key={v}
                  initial={reduce ? false : { y: 10, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  transition={{ delay: 0.03 * i, type: 'spring', stiffness: 520, damping: 30 }}
                  whileTap={ok ? { scale: 0.88 } : undefined}
                  disabled={!ok}
                  aria-disabled={sent || undefined}
                  onClick={() => {
                    if (sent) return
                    setSent(true)
                    haptic(12)
                    onBid(v)
                  }}
                  aria-label={ok ? `Замовити ${v}` : `${v} — не можна`}
                  className={`relative grid place-items-center rounded-full font-extrabold tabular transition-colors duration-150 ${
                    dense ? 'h-9 w-9 text-[16px]' : 'h-10 w-10 text-[17px] sm:h-11 sm:w-11'
                  } ${
                    ok
                      ? 'bg-chip text-fg ring-1 ring-line/10 hover:bg-accent hover:text-accent-fg hover:ring-accent active:bg-accent active:text-accent-fg'
                      : 'cursor-not-allowed text-fg/40'
                  }`}
                >
                  {v}
                  {!ok && (
                    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 40 40" aria-hidden>
                      <line x1="12" y1="28" x2="28" y2="12" stroke="var(--color-loss)" strokeWidth="1.8" strokeLinecap="round" opacity="0.75" />
                    </svg>
                  )}
                </motion.button>
              )
            })}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
