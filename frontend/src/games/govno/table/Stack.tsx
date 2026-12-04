import { AnimatePresence, motion } from 'motion/react'
import { CardBack } from '../../../components/cards/CardBack'
import { CARD_RADIUS } from '../../../lib/theme'

/** Visible layers for a deck of `count` cards: one per ~3 cards, at most 8 (a full 18-card deck looks thick). */
export const stackLayers = (count: number) => (count <= 0 ? 0 : Math.min(8, 1 + Math.floor((count - 1) / 3)))

/**
 * A face-down deck: layered card backs whose thickness grows with the card count, and a count chip.
 * The top layer sits highest (offset up-left), so a thicker deck visibly rises.
 */
export function Stack({ count, w, chip = true, chipSide = 'right' }: { count: number; w: number; chip?: boolean; chipSide?: 'left' | 'right' }) {
  const layers = stackLayers(count)
  const step = Math.max(1, w * 0.035)
  const h = w * 1.4
  return (
    <div className="relative" style={{ width: w, height: h }}>
      {count === 0 && (
        <div
          className="absolute inset-0 border border-dashed border-line/20"
          style={{ borderRadius: w * CARD_RADIUS }}
          aria-hidden
        />
      )}
      <AnimatePresence initial={false}>
        {Array.from({ length: layers }, (_, i) => (
          <motion.div
            key={i}
            className="absolute inset-0"
            style={{ borderRadius: w * CARD_RADIUS, boxShadow: i === 0 ? 'var(--shadow-card)' : undefined, zIndex: i }}
            initial={{ opacity: 0, x: -i * step * 0.5, y: -i * step - 6 }}
            animate={{ opacity: 1, x: -i * step * 0.5, y: -i * step }}
            exit={{ opacity: 0, y: -i * step - 6 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
          >
            <CardBack w={w} />
          </motion.div>
        ))}
      </AnimatePresence>
      {chip && (
        <motion.span
          key={count}
          initial={{ scale: 1.35 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 600, damping: 18 }}
          className={`absolute -top-2 z-20 grid h-[20px] min-w-[20px] place-items-center rounded-full bg-dusk px-1 text-[11px] font-bold text-fg ring-1 ring-accent/35 tabular ${chipSide === 'right' ? '-right-2' : '-left-2'}`}
          style={{ marginTop: -layers * step }}
        >
          {count}
        </motion.span>
      )}
    </div>
  )
}
