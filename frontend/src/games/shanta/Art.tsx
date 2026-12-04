import { motion } from 'motion/react'
import { PlayingCard } from '../../components/cards/PlayingCard'
import { SuitIcon } from '../../components/cards/SuitIcon'
import type { GameArtProps } from '../types'

const HAND = ['AH', 'KD', '7S', 'QC', '10H']

/**
 * Shanta's cover: a fanned hand (Т♥ К♦ 7♠ Д♣ 10♥) with the special 7♠ raised in the middle.
 * `intro` fans the cards out; `live` adds a slow idle sway (disabled by reduced motion via MotionConfig);
 * `active` opens the fan a little wider (tile hover). The 7♠ shimmer is switched off here: a cover, not a hand.
 */
export function ShantaArt({ w = 70, live, intro = true, active }: GameArtProps) {
  return (
    <div className="relative mx-auto [&_.seven-glow]:animate-none" style={{ width: w * 3.4, height: w * 1.75 }}>
      <motion.div
        className="absolute inset-0"
        style={{ transformOrigin: '50% 140%' }}
        animate={live ? { rotate: [-1.6, 1.6, -1.6] } : { rotate: 0 }}
        transition={live ? { duration: 7, repeat: Infinity, ease: 'easeInOut' } : { duration: 0.3 }}
      >
        {HAND.map((c, i) => {
          const k = i - 2
          const seven = c === '7S'
          return (
            <motion.div
              key={c}
              className="absolute left-1/2 top-2"
              style={{ marginLeft: -w / 2, transformOrigin: '50% 160%', zIndex: seven ? 10 : i }}
              initial={intro ? { rotate: 0, y: 30, opacity: 0 } : false}
              animate={{
                rotate: k * (active ? 16 : 13),
                y: Math.abs(k) * 5 + (seven ? (active ? -16 : -8) : 0),
                opacity: 1,
              }}
              transition={{ delay: intro ? 0.15 + i * 0.07 : 0, type: 'spring', stiffness: 160, damping: 18 }}
            >
              <PlayingCard card={c} w={w} shadow="lg" />
            </motion.div>
          )
        })}
      </motion.div>
    </div>
  )
}

/** Tiny badge mark: a 7♠ card corner. */
export function ShantaMark({ size }: { size: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[28%] bg-card font-display font-black leading-none text-suit-black shadow-[var(--shadow-card-sm)]"
      style={{ width: size * 0.78, height: size, fontSize: size * 0.42 }}
      aria-hidden
    >
      <span className="flex flex-col items-center">
        7
        <SuitIcon suit="S" size={size * 0.36} className="-mt-px" />
      </span>
    </span>
  )
}
