// The pile in the middle of the table: the last few cards (scattered, stable tilt per card), cards flying in from
// the thrower, hands landing on a match, and the whole pile sweeping to whoever takes it.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { CardCode } from '../../../protocol'
import type { Point } from '../../../components/table/geometry'
import { PlayingCard } from '../../../components/cards/PlayingCard'
import { hashUnit } from '../../../lib/cards'
import { alpha } from '../../../lib/theme'
import { PALM_ASPECT, PALM_CENTER, Palm } from '../Art'

/** How many top cards of the pile are drawn. */
export const PILE_SHOWN = 4

/** Stable scatter for the card at `index` of the pile (same on every render / client). */
export function scatter(index: number, card: CardCode, w: number) {
  const a = hashUnit(`${index}:${card}`)
  const b = hashUnit(`${card}:${index}:y`)
  return { x: a * w * 0.14, y: b * w * 0.1, rotate: a * 15 + b * 4 }
}

export interface PileCard {
  key: string
  index: number
  card: CardCode
}

interface PileProps {
  cards: PileCard[]
  center: Point
  w: number
  /** Where a freshly thrown card comes from (table coords), by card key; absent → no flight. */
  originOf: (key: string) => Point | null
}

export function PileCards({ cards, center, w, originOf }: PileProps) {
  const h = w * 1.4
  return (
    <AnimatePresence initial={false}>
      {cards.map((c, k) => {
        const s = scatter(c.index, c.card, w)
        const from = originOf(c.key)
        return (
          <motion.div
            key={c.key}
            className="pointer-events-none absolute"
            style={{
              left: center.x - w / 2,
              top: center.y - h / 2,
              zIndex: c.index,
            }}
            initial={
              from
                ? {
                    x: from.x - center.x,
                    y: from.y - center.y,
                    rotate: s.rotate + (from.x < center.x ? -70 : 70),
                    scale: 0.7,
                    opacity: 1,
                  }
                : false
            }
            animate={{
              x: s.x,
              y: s.y,
              rotate: s.rotate,
              scale: 1,
              opacity: k < cards.length - PILE_SHOWN ? 0 : 1,
            }}
            exit={{ opacity: 0, transition: { duration: 0.15 } }}
            transition={{
              type: 'spring',
              stiffness: 330,
              damping: 27,
              mass: 0.9,
            }}
          >
            <PlayingCard card={c.card} w={w} initialFaceDown={!!from} shadow={k === cards.length - 1 ? 'lg' : 'md'} />
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}

export interface HandOnPile {
  key: string
  seat: number
  color: string
  /** The slapper's seat (table coords): the hand comes from there and points at the pile. */
  from: Point
  order: number
}

/** A comic impact star: `n` spikes between radius `r` and `r * inner`. */
function burstPoints(n: number, r: number, inner: number) {
  return Array.from({ length: n * 2 }, (_, k) => {
    const a = (Math.PI * k) / n - Math.PI / 2
    const rr = k % 2 ? r * inner : r
    return `${(Math.cos(a) * rr).toFixed(1)},${(Math.sin(a) * rr).toFixed(1)}`
  }).join(' ')
}

/**
 * Hands on the pile in slap order, newest on top, each coming from its owner's side (cuff towards them).
 * A slam: the hand drops in from above (big, high, its shadow growing on the pile), squashes on impact,
 * springs back; a comic burst in the owner's colour and speed lines flash out from under it.
 */
export function Hands({ hands, center, w }: { hands: HandOnPile[]; center: Point; w: number }) {
  const size = w * 1.1
  const reduce = useReducedMotion()
  return (
    <AnimatePresence initial={false}>
      {hands.map((hd) => {
        const dx = center.x - hd.from.x
        const dy = center.y - hd.from.y
        const dist = Math.hypot(dx, dy) || 1
        const rot = (Math.atan2(dx, -dy) * 180) / Math.PI + hashUnit(hd.key) * 16
        // a bit towards its owner (hands from different sides don't cover each other), plus a little jitter
        const off = {
          x: (-dx / dist) * w * 0.22 + hashUnit(`${hd.key}:x`) * w * 0.18,
          y: (-dy / dist) * w * 0.22 + hashUnit(`${hd.key}:y`) * w * 0.16,
        }
        const hit = 0.13 // s: the moment the hand lands
        const burst = size * 0.95
        return (
          <motion.div
            key={hd.key}
            className="pointer-events-none absolute"
            style={{
              left: center.x + off.x,
              top: center.y + off.y,
              width: 0,
              height: 0,
              zIndex: 100 + hd.order,
              rotate: rot,
            }}
            exit={{ opacity: 0, scale: 1.12, transition: { duration: 0.22 } }}
          >
            {/* impact burst + speed lines (under the hand) */}
            {!reduce && (
              <motion.svg
                className="absolute"
                style={{ left: -burst, top: -burst }}
                width={burst * 2}
                height={burst * 2}
                viewBox="-100 -100 200 200"
                initial={{ scale: 0.25, opacity: 0 }}
                animate={{ scale: [0.25, 1.05, 1.25], opacity: [0, 1, 0] }}
                transition={{
                  delay: hit - 0.02,
                  duration: 0.42,
                  times: [0, 0.3, 1],
                  ease: 'easeOut',
                }}
                aria-hidden
              >
                <polygon points={burstPoints(9, 92, 0.62)} fill={hd.color} stroke="#2b1d33" strokeWidth="5" strokeLinejoin="round" />
                <polygon points={burstPoints(9, 62, 0.6)} fill="#fff" opacity="0.85" />
                {Array.from({ length: 6 }, (_, k) => {
                  const a = (Math.PI * 2 * (k + 0.5 + hashUnit(`${hd.key}:${k}`) * 0.3)) / 6
                  return (
                    <line
                      key={k}
                      x1={Math.cos(a) * 70}
                      y1={Math.sin(a) * 70}
                      x2={Math.cos(a) * 98}
                      y2={Math.sin(a) * 98}
                      stroke="#fff"
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                  )
                })}
              </motion.svg>
            )}
            {/* contact shadow: small and faint while the hand is high, full at impact */}
            <motion.div
              className="absolute rounded-full"
              style={{
                width: size * 0.95,
                height: size * 0.8,
                left: -size * 0.47,
                top: -size * 0.36,
                background: alpha('shade', 55),
                filter: 'blur(6px)',
              }}
              initial={reduce ? false : { scale: 0.35, opacity: 0, y: size * 0.35 }}
              animate={{ scale: 1, opacity: 1, y: size * 0.06 }}
              transition={{ duration: hit, ease: 'easeIn' }}
            />
            {/* the hand: from the owner's side and from above, slam, squash, settle */}
            <motion.div
              className="absolute"
              style={{
                left: -size * PALM_CENTER.x,
                top: -size * PALM_ASPECT * PALM_CENTER.y,
                transformOrigin: `${PALM_CENTER.x * 100}% ${PALM_CENTER.y * 100}%`,
              }}
              initial={reduce ? { opacity: 0 } : { y: size * 1.1, scale: 1.75, opacity: 0 }}
              animate={
                reduce
                  ? { opacity: 1 }
                  : {
                      y: [size * 1.1, 0, 0, 0],
                      scale: [1.75, 0.9, 1.05, 1],
                      scaleY: [1, 0.86, 1.03, 1],
                      opacity: [0, 1, 1, 1],
                    }
              }
              transition={
                reduce
                  ? { duration: 0.12 }
                  : {
                      duration: 0.36,
                      times: [0, hit / 0.36, 0.62, 1],
                      ease: ['easeIn', 'easeOut', 'easeInOut'],
                    }
              }
            >
              <Palm size={size} color={hd.color} />
            </motion.div>
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}

export interface Sweep {
  seq: number
  cards: PileCard[]
  to: Point
  count: number
}

/** The taken pile flying to its new owner: cards shrink into the taker's deck one after another. */
export function SweepCards({ sweep, center, w }: { sweep: Sweep; center: Point; w: number }) {
  const h = w * 1.4
  return (
    <>
      {sweep.cards.map((c, i) => {
        const s = scatter(c.index, c.card, w)
        return (
          <motion.div
            key={`${sweep.seq}:${c.key}`}
            className="pointer-events-none absolute"
            style={{
              left: center.x - w / 2,
              top: center.y - h / 2,
              zIndex: 50 + i,
            }}
            initial={{ x: s.x, y: s.y, rotate: s.rotate, scale: 1, opacity: 1 }}
            animate={{
              x: sweep.to.x - center.x,
              y: sweep.to.y - center.y,
              rotate: s.rotate + 120,
              scale: 0.4,
              opacity: [1, 1, 0],
            }}
            transition={{
              delay: 0.32 + i * 0.05,
              duration: 0.55,
              ease: [0.5, 0, 0.2, 1],
              opacity: {
                delay: 0.32 + i * 0.05,
                duration: 0.55,
                times: [0, 0.75, 1],
              },
            }}
          >
            <PlayingCard card={c.card} w={w} shadow="md" />
          </motion.div>
        )
      })}
      <motion.div
        key={`plus-${sweep.seq}`}
        className="pointer-events-none absolute z-[120] rounded-full bg-loss px-2 py-0.5 font-display text-sm font-black text-ava-fg shadow-[var(--shadow-card)] tabular"
        style={{ left: sweep.to.x, top: sweep.to.y, x: '-50%' }}
        initial={{ opacity: 0, y: 0, scale: 0.6 }}
        animate={{ opacity: [0, 1, 1, 0], y: -34, scale: 1 }}
        transition={{ delay: 0.75, duration: 1.1, times: [0, 0.15, 0.75, 1] }}
      >
        +{sweep.count}
      </motion.div>
    </>
  )
}
