import { AnimatePresence, motion } from 'motion/react'
import type { GameView } from '../../protocol'
import { haptic } from '../../lib/format'
import { useElementSize } from '../../lib/hooks'
import { useEffect } from 'react'

interface Props {
  game: GameView
  onBid: (v: number) => void
  /** Reports the panel's height (0 when closed) so the table can keep seats above it. */
  onHeight?: (h: number) => void
}

export function BidPanel({ game, onBid, onHeight }: Props) {
  const [ref, size] = useElementSize<HTMLDivElement>()
  const allowed = game.allowed_bids
  const open = game.phase === 'bidding' && allowed != null
  const options = Array.from({ length: game.hand_size + 1 }, (_, i) => i)
  const sum = game.seats.reduce((a, s) => a + (s.bid ?? 0), 0)
  const forbidden = allowed ? options.filter((v) => !allowed.includes(v)) : []
  const h = open ? size.height : 0
  useEffect(() => onHeight?.(h ? h + 8 : 0), [h, onHeight])

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          ref={ref}
          initial={{ y: 40, opacity: 0, scale: 0.98 }}
          animate={{ y: 0, opacity: 1, scale: 1 }}
          exit={{ y: 30, opacity: 0, scale: 0.98 }}
          transition={{ type: 'spring', stiffness: 420, damping: 34 }}
          className="glass absolute inset-x-2 bottom-2 z-40 mx-auto max-w-lg rounded-panel p-3 sm:p-4"
        >
          <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
            <div className="font-display text-lg font-extrabold text-fg">
              {game.hand_hidden ? 'Замовляй наосліп' : 'Скільки візьмеш?'}
            </div>
            <div className="text-xs text-fg-muted tabular">
              Замовлено {sum} з {game.hand_size}
            </div>
          </div>
          <div className="flex flex-wrap justify-center gap-1.5">
            {options.map((v) => {
              const ok = allowed!.includes(v)
              return (
                <motion.button
                  key={v}
                  whileTap={ok ? { scale: 0.9 } : undefined}
                  disabled={!ok}
                  onClick={() => {
                    haptic(12)
                    onBid(v)
                  }}
                  aria-label={ok ? `Замовити ${v}` : `${v} — заборонено`}
                  className={`relative grid h-11 min-w-10 flex-1 sm:min-w-12 basis-[calc(10%-6px)] place-items-center rounded-btn text-lg font-extrabold tabular transition-colors sm:h-13 min-[400px]:h-12 ${
                    ok
                      ? 'border border-line/10 bg-chip text-fg hover:bg-accent hover:text-accent-fg'
                      : 'border border-line/5 text-fg/30'
                  }`}
                  style={{ maxWidth: 64 }}
                >
                  {v}
                  {!ok && (
                    <svg className="absolute inset-0 h-full w-full" viewBox="0 0 40 40" preserveAspectRatio="none" aria-hidden>
                      <line x1="8" y1="32" x2="32" y2="8" stroke="var(--color-loss)" strokeWidth="1.6" strokeLinecap="round" opacity="0.8" />
                    </svg>
                  )}
                </motion.button>
              )
            })}
          </div>
          {forbidden.length > 0 && (
            <div className="mt-2 px-1 text-center text-[12px] leading-snug text-fg/50">
              Ти останній: не можна {forbidden.join(', ')} — сума замовлень не може дорівнювати {game.hand_size}
            </div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  )
}
