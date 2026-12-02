import { motion } from 'motion/react'
import { PlayingCard } from '../cards/PlayingCard'

const HERO = ['AH', 'KD', '7S', 'QC', '10H']

/** The fanned hero cards (Т♥ К♦ 7♠ Д♣ 10♥) — the brand mark with <Logo/>. `still` = no entrance animation. */
export function HeroFan({ w = 70, still }: { w?: number; still?: boolean }) {
  return (
    <div className="relative mx-auto" style={{ width: w * 3.4, height: w * 1.75 }}>
      {HERO.map((c, i) => {
        const k = i - 2
        return (
          <motion.div
            key={c}
            className="absolute left-1/2 top-2"
            style={{ marginLeft: -w / 2, transformOrigin: '50% 160%', zIndex: c === '7S' ? 10 : i }}
            initial={still ? false : { rotate: 0, y: 30, opacity: 0 }}
            animate={{ rotate: k * 13, y: Math.abs(k) * 5 + (c === '7S' ? -8 : 0), opacity: 1 }}
            transition={{ delay: 0.15 + i * 0.07, type: 'spring', stiffness: 160, damping: 18 }}
          >
            <PlayingCard card={c} w={w} shadow="lg" />
          </motion.div>
        )
      })}
    </div>
  )
}

