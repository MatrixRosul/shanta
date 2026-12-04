import { AnimatePresence, motion } from 'motion/react'
import { shadow } from '../../../lib/theme'
import { CARD_RADIUS } from '../../../lib/theme'
import { useEffect, useState } from 'react'
import type { Phase, TrickEntry } from '../protocol'
import { hashUnit } from '../../../lib/cards'
import { sevenLabel } from '../cards'
import { PlayingCard } from '../../../components/cards/PlayingCard'
import { SuitIcon } from '../../../components/cards/SuitIcon'
import type { Point } from '../../../components/table/geometry'
import type { PlayOrigin } from '../../../store/game'

interface Props {
  trick: TrickEntry[]
  phase: Phase
  winnerSeat: number | null
  cardW: number
  rel: (seat: number) => number
  spot: (rel: number) => Point
  seatPos: (rel: number) => Point
  /** Converts a viewport point to table coordinates. */
  toLocal: (p: Point) => Point
  playOrigin: PlayOrigin | null
}

type Stage = 'live' | 'highlight' | 'sweep'

export function Trick({ trick, phase, winnerSeat, cardW, rel, spot, seatPos, toLocal, playOrigin }: Props) {
  const [stage, setStage] = useState<Stage>('live')
  const complete = phase === 'trick_complete' && winnerSeat != null

  useEffect(() => {
    if (!complete) {
      setStage('live')
      return
    }
    const a = setTimeout(() => setStage('highlight'), 380)
    const b = setTimeout(() => setStage('sweep'), 1050)
    return () => {
      clearTimeout(a)
      clearTimeout(b)
    }
  }, [complete, trick.length])

  const ch = cardW * 1.4
  const winnerPos = winnerSeat != null ? seatPos(rel(winnerSeat)) : null

  return (
    <AnimatePresence>
      {trick.map((t, i) => {
        const r = rel(t.seat)
        const p = spot(r)
        const from = seatPos(r)
        const tilt = hashUnit(t.card + t.seat) * 9
        const isWinner = complete && t.seat === winnerSeat
        const mine = r === 0 && playOrigin?.card === t.card && Date.now() - playOrigin.at < 3000
        const origin = mine ? toLocal(playOrigin) : from
        const initial = {
          x: origin.x - p.x,
          y: origin.y - p.y,
          rotate: mine ? playOrigin.rotate : tilt * 3,
          scale: mine ? 1.2 : 0.55,
          opacity: mine ? 1 : 0,
        }
        let animate: Record<string, number> = { x: 0, y: 0, rotate: tilt, scale: 1, opacity: 1 }
        if (stage === 'highlight' && complete) {
          animate = isWinner
            ? { x: 0, y: -4, rotate: 0, scale: 1.1, opacity: 1 }
            : { x: 0, y: 0, rotate: tilt, scale: 0.96, opacity: 0.8 }
        }
        if (stage === 'sweep' && complete && winnerPos) {
          animate = {
            x: winnerPos.x - p.x,
            y: winnerPos.y - p.y,
            rotate: tilt * 2,
            scale: 0.35,
            opacity: 0,
          }
        }
        const label = t.card === '7S' && t.seven_mode ? sevenLabel(t.seven_mode, t.declared_suit) : null
        return (
          <motion.div
            key={`${t.seat}-${t.card}`}
            className="absolute"
            style={{
              left: p.x - cardW / 2,
              top: p.y - ch / 2,
              width: cardW,
              height: ch,
              zIndex: isWinner ? 30 : 10 + i,
            }}
            initial={initial}
            animate={animate}
            exit={{ opacity: 0, scale: 0.8, transition: { duration: 0.2 } }}
            transition={
              stage === 'sweep'
                ? { duration: 0.45, ease: [0.5, 0, 0.75, 0], delay: i * 0.03 }
                : { type: 'spring', stiffness: 300, damping: 26, mass: 0.9 }
            }
          >
            <PlayingCard card={t.card} w={cardW} shadow="lg" />
            {isWinner && stage !== 'live' && (
              <motion.div
                className="pointer-events-none absolute inset-0"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                style={{
                  borderRadius: cardW * CARD_RADIUS,
                  boxShadow: shadow('glow'),
                }}
              />
            )}
            {label && (
              <motion.div
                initial={{ opacity: 0, y: -6, scale: 0.8 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ delay: 0.25, type: 'spring', stiffness: 400, damping: 22 }}
                className="absolute left-1/2 top-full z-40 mt-1 flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-extrabold text-accent-fg shadow-[var(--shadow-card)]"
                style={{ rotate: -tilt }}
              >
                {label.text}
                {label.suit && <SuitIcon suit={label.suit} size={11} />}
              </motion.div>
            )}
          </motion.div>
        )
      })}
    </AnimatePresence>
  )
}
