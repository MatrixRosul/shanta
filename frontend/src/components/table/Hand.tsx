import { motion } from 'motion/react'
import { alpha, CARD_RADIUS, shadow } from '../../lib/theme'
import { useEffect, useRef } from 'react'
import type { CardCode } from '../../protocol'
import { PlayingCard } from '../cards/PlayingCard'
import { haptic } from '../../lib/format'

export interface DealTiming {
  active: boolean
  /** Seconds after deal start when my k-th card lands. */
  arrival: (k: number) => number
  /** Seconds after deal start when dealing is over. */
  end: number
}

interface Props {
  cards: CardCode[]
  hidden: boolean
  hiddenCount: number
  width: number
  cardW: number
  canPlay: boolean
  legal: Set<CardCode>
  selected: CardCode | null
  onSelect: (c: CardCode | null) => void
  onPlay: (c: CardCode, el: HTMLElement, rotate: number) => void
  deal: DealTiming
}

const LIFT = 26

export function handHeight(cardW: number) {
  return Math.round(cardW * 1.4 + LIFT + 14)
}

export function Hand({ cards, hidden, hiddenCount, width, cardW, canPlay, legal, selected, onSelect, onPlay, deal }: Props) {
  const firstRender = useRef(true)
  useEffect(() => {
    firstRender.current = false
  }, [])

  const items: { key: string; card: CardCode | null }[] = hidden
    ? Array.from({ length: hiddenCount }, (_, i) => ({ key: `slot-${i}`, card: null }))
    : cards.map((c) => ({ key: c, card: c }))

  const n = items.length
  const avail = Math.max(120, width - 20 - cardW * 0.18)
  let cw = cardW
  let step = n > 1 ? Math.min(cw * 0.64, (avail - cw) / (n - 1)) : 0
  const minStep = Math.max(14, cw * 0.25)
  if (n > 1 && step < minStep) {
    cw = Math.max(40, Math.min(cw, avail - minStep * (n - 1)))
    step = Math.min(cw * 0.64, (avail - cw) / (n - 1))
  }
  const ch = cw * 1.4
  const total = cw + step * (n - 1)
  const x0 = (width - total) / 2
  const arc = Math.min(16, n * 2)
  const sag = Math.min(10, n * 1.1)
  const H = handHeight(cardW)

  return (
    <div className="relative w-full select-none" style={{ height: H }}>
      {items.map((it, i) => {
        const t = n > 1 ? (i / (n - 1)) * 2 - 1 : 0
        const rotate = (t * arc) / 2
        const isSel = it.card != null && selected === it.card
        const isLegal = it.card != null && legal.has(it.card)
        const playable = canPlay && isLegal
        const dimmed = canPlay && !isLegal
        const y = t * t * sag - sag + (isSel ? -LIFT : 0) + (dimmed ? 8 : 0) + (playable && !isSel ? -4 : 0)
        const mountFaceDown = !firstRender.current
        const dealDelay = deal.active ? deal.arrival(i) : 0
        const flipDelay = deal.active ? deal.end + i * 0.025 : i * 0.03
        return (
          <motion.div
            key={it.key}
            className="absolute bottom-1.5"
            style={{ left: 0, width: cw, height: ch, zIndex: i, transformOrigin: '50% 100%' }}
            initial={
              deal.active
                ? { x: x0 + i * step, y: -140, rotate: rotate - 25, opacity: 0, scale: 0.6 }
                : false
            }
            animate={{ x: x0 + i * step, y, rotate, opacity: 1, scale: isSel ? 1.05 : 1 }}
            transition={{
              type: 'spring',
              stiffness: 420,
              damping: 34,
              mass: 0.8,
              delay: deal.active ? dealDelay : 0,
              opacity: { duration: 0.15, delay: deal.active ? dealDelay : 0 },
            }}
          >
            <motion.div
              className="h-full w-full"
              style={{ touchAction: 'none', cursor: playable ? 'pointer' : 'default' }}
              drag={playable ? 'y' : false}
              dragConstraints={{ top: -240, bottom: 0 }}
              dragElastic={{ top: 0.9, bottom: 0.1 }}
              dragSnapToOrigin
              dragMomentum={false}
              whileHover={playable && !isSel ? { y: -10 } : undefined}
              whileDrag={{ scale: 1.08, zIndex: 50 }}
              onDragEnd={(e, info) => {
                if (info.offset.y < -60 && it.card) {
                  haptic(15)
                  onPlay(it.card, (e.target as HTMLElement).closest('[data-card]') as HTMLElement, rotate)
                }
              }}
              onTap={(e) => {
                if (!it.card || !canPlay) return
                if (!isLegal) {
                  haptic(30)
                  return
                }
                if (isSel) {
                  haptic(15)
                  onPlay(it.card, (e.target as HTMLElement).closest('[data-card]') as HTMLElement, rotate)
                } else {
                  haptic(8)
                  onSelect(it.card)
                }
              }}
            >
              <div data-card className="relative h-full w-full">
                <PlayingCard
                  card={it.card}
                  w={cw}
                  faceUp={!hidden}
                  initialFaceDown={mountFaceDown}
                  flipDelay={flipDelay}
                  shadow={isSel ? 'lg' : 'md'}
                  style={{
                    filter: dimmed ? 'brightness(0.55) saturate(0.55)' : undefined,
                    transition: 'filter 220ms',
                  }}
                />
                {playable && (
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{
                      borderRadius: cw * CARD_RADIUS,
                      boxShadow: isSel
                        ? shadow('glow')
                        : `0 0 0 1.5px ${alpha('accent', 60)}`,
                      transition: 'box-shadow 200ms',
                    }}
                  />
                )}
              </div>
            </motion.div>
          </motion.div>
        )
      })}
    </div>
  )
}
