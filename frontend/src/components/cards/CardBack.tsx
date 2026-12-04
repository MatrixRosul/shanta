import { createContext, memo, useContext } from 'react'
import { alpha, CARD_RADIUS } from '../../lib/theme'
import { PLATFORM_NAME } from '../../lib/brand'

/** Monogram on card backs: the platform's initial by default; a game's table provides its own (Shanta: «Ш»). */
export const CardBackMark = createContext(PLATFORM_NAME.slice(0, 1))

export const CardBack = memo(function CardBack({ w }: { w: number }) {
  const r = w * CARD_RADIUS
  const mark = useContext(CardBackMark)
  return (
    <div
      className="card-back"
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: r,
        overflow: 'hidden',
        boxShadow: `inset 0 0 0 1px ${alpha('shade', 35)}`,
      }}
    >
      <div
        style={{
          position: 'absolute',
          inset: w * 0.06,
          borderRadius: r * 0.6,
          border: `${Math.max(1, w * 0.012)}px solid ${alpha('accent', 50)}`,
          boxShadow: `inset 0 0 0 2px ${alpha('shade', 18)}`,
          display: 'grid',
          placeItems: 'center',
        }}
      >
        {w >= 30 && (
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 900,
              fontSize: w * 0.3,
              color: alpha('accent-hi', 85),
              textShadow: `0 1px 0 ${alpha('shade', 35)}`,
            }}
          >
            {mark}
          </span>
        )}
      </div>
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: `linear-gradient(135deg, ${alpha('haze', 14)} 0%, transparent 40%)`,
        }}
      />
    </div>
  )
})
