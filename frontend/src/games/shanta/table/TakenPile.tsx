import { AnimatePresence, motion } from 'motion/react'
import { hashUnit } from '../../../lib/cards'
import { CardBack } from '../../../components/cards/CardBack'
import { BUMP_DELAY } from './BidBadge'

const MAX = 6

/**
 * Taken tricks next to a seat: one small face-down stack per trick, growing sideways
 * (towards the table centre). Capped at 6 stacks, then "+N". New stacks land when the trick sweep arrives;
 * all of them fly away when a new deal starts (count → 0).
 */
export function TakenPile({
  count,
  w,
  side,
  seed,
  inline,
}: {
  count: number
  w: number
  side: 'left' | 'right'
  seed: string
  /** Lay out in the normal flow (my strip) instead of hanging off the avatar. */
  inline?: boolean
}) {
  const shown = Math.min(count, MAX)
  const h = w * 1.4
  const step = w * 0.55
  const extra = count - MAX
  return (
    <div
      className={`pointer-events-none flex items-end ${inline ? 'relative shrink-0' : 'absolute bottom-0'}`}
      style={
        inline
          ? { flexDirection: 'row' }
          : {
              [side === 'right' ? 'left' : 'right']: '100%',
              [side === 'right' ? 'marginLeft' : 'marginRight']: 5,
              flexDirection: side === 'right' ? 'row' : 'row-reverse',
            }
      }
      aria-label={count ? `Взяток: ${count}` : undefined}
    >
      <div className="relative" style={{ width: shown ? w + (shown - 1) * step : 0, height: h }}>
        <AnimatePresence initial={false}>
          {Array.from({ length: shown }, (_, i) => {
            const rot = (hashUnit(seed + i) - 0.5) * 18
            const pos = side === 'right' ? { left: i * step } : { right: i * step }
            return (
              <motion.div
                key={i}
                className="absolute bottom-0"
                style={{ ...pos, width: w, height: h, zIndex: i }}
                initial={{ opacity: 0, scale: 1.7, y: -16, rotate: rot * 3 }}
                animate={{ opacity: 1, scale: 1, y: 0, rotate: rot }}
                exit={{ opacity: 0, scale: 0.5, y: -18, rotate: rot * 2, transition: { duration: 0.35, delay: (shown - i) * 0.04 } }}
                transition={{ type: 'spring', stiffness: 520, damping: 24, delay: BUMP_DELAY - 0.08 }}
              >
                {/* a trick = a few cards squared up */}
                <div className="absolute inset-0" style={{ transform: 'translate(1.5px, -1.5px) rotate(4deg)' }}>
                  <CardBack w={w} />
                </div>
                <div className="absolute inset-0" style={{ filter: 'drop-shadow(0 2px 3px rgb(10 10 40 / .45))' }}>
                  <CardBack w={w} />
                </div>
              </motion.div>
            )
          })}
        </AnimatePresence>
      </div>
      <AnimatePresence>
        {extra > 0 && (
          <motion.span
            key={extra}
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 20, delay: BUMP_DELAY }}
            className="mx-0.5 mb-0.5 rounded-full bg-dusk px-1 text-[11px] font-extrabold leading-[15px] text-accent-hi ring-1 ring-accent/30 tabular"
          >
            +{extra}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  )
}
