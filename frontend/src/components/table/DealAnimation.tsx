import { motion } from 'motion/react'
import { CARD_RADIUS, shadow } from '../../lib/theme'
import { CardBack } from '../cards/CardBack'
import type { Point } from './geometry'

export interface DealPlan {
  seq: number
  n: number
  handSize: number
  firstSeat: number
  stagger: number
  flight: number
}

export function makeDealPlan(seq: number, n: number, handSize: number, firstSeat: number): DealPlan {
  const total = n * handSize
  const stagger = Math.min(0.075, 1.3 / Math.max(1, total))
  return { seq, n, handSize, firstSeat, stagger, flight: 0.34 }
}

export const dealDuration = (p: DealPlan) => p.n * p.handSize * p.stagger + p.flight

interface Props {
  plan: DealPlan
  deck: Point
  w: number
  target: (seat: number) => Point
}

/** Card backs flying from the stock to each seat, one at a time in deal order. */
export function DealAnimation({ plan, deck, w, target }: Props) {
  const total = plan.n * plan.handSize
  const h = w * 1.4
  return (
    <div className="pointer-events-none absolute inset-0 z-40">
      {Array.from({ length: total }, (_, i) => {
        const seat = (plan.firstSeat + i) % plan.n
        const t = target(seat)
        const jitter = ((i * 37) % 11) - 5
        return (
          <motion.div
            key={`${plan.seq}-${i}`}
            className="absolute"
            style={{ left: deck.x - w / 2, top: deck.y - h / 2, width: w, height: h }}
            initial={{ x: 0, y: 0, rotate: 0, opacity: 0, scale: 1 }}
            animate={{
              x: [0, t.x - deck.x],
              y: [0, t.y - deck.y],
              rotate: [0, 180 + jitter * 6],
              opacity: [1, 1, 0],
              scale: [1, 0.7],
            }}
            transition={{
              delay: i * plan.stagger,
              duration: plan.flight,
              ease: [0.25, 0.6, 0.35, 1],
              opacity: { delay: i * plan.stagger, duration: plan.flight, times: [0, 0.8, 1] },
            }}
          >
            <div className="relative h-full w-full" style={{ borderRadius: w * CARD_RADIUS, boxShadow: shadow('card') }}>
              <CardBack w={w} />
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}
