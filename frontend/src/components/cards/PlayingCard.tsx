import { motion } from 'motion/react'
import { CARD_RADIUS, shadow } from '../../lib/theme'
import type { CSSProperties } from 'react'
import type { CardCode } from '../../protocol'
import { CardBack } from './CardBack'
import { CardFace } from './CardFace'

interface Props {
  card: CardCode | null
  w: number
  faceUp?: boolean
  /** Animate flip transitions (otherwise switch instantly). */
  flipDelay?: number
  /** Mount showing the back, then turn to `faceUp` (after `flipDelay`). */
  initialFaceDown?: boolean
  minimal?: boolean
  className?: string
  style?: CSSProperties
  shadow?: 'sm' | 'md' | 'lg' | 'none'
}

const SHADOWS = {
  none: 'none',
  sm: shadow('card-sm'),
  md: shadow('card'),
  lg: shadow('card-lg'),
}

/** A playing card that can flip between back and face with a 3D turn. */
export function PlayingCard({ card, w, faceUp = true, flipDelay = 0, initialFaceDown, minimal, className, style, shadow = 'md' }: Props) {
  const h = Math.round(w * 1.4)
  const showFace = faceUp && card != null
  return (
    <div
      className={className}
      style={{ width: w, height: h, position: 'relative', perspective: w * 8, ...style }}
    >
      <motion.div
        initial={initialFaceDown ? { rotateY: 180 } : false}
        animate={{ rotateY: showFace ? 0 : 180 }}
        transition={{ duration: 0.45, delay: flipDelay, ease: [0.3, 0.7, 0.3, 1] }}
        style={{
          position: 'absolute',
          inset: 0,
          transformStyle: 'preserve-3d',
          borderRadius: w * CARD_RADIUS,
          boxShadow: SHADOWS[shadow],
        }}
      >
        <div style={{ position: 'absolute', inset: 0, backfaceVisibility: 'hidden', WebkitBackfaceVisibility: 'hidden' }}>
          {card && <CardFace card={card} w={w} minimal={minimal} />}
        </div>
        <div
          style={{
            position: 'absolute',
            inset: 0,
            transform: 'rotateY(180deg)',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
          }}
        >
          <CardBack w={w} />
        </div>
      </motion.div>
    </div>
  )
}
