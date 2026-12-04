import { createContext, memo, useContext } from 'react'
import { alpha, CARD_RADIUS, fade, tok } from '../../lib/theme'
import type { CardCode, Suit } from '../../protocol'
import { parseCard, RANK_LABEL, type Rank } from '../../lib/cards'
import { SUIT_PATHS, suitColor } from './SuitIcon'

// Pip positions (x%, y%) inside the pip box; lower-half pips are drawn upside down.
const PIPS: Partial<Record<Rank, [number, number][]>> = {
  '6': [[25, 12], [75, 12], [25, 50], [75, 50], [25, 88], [75, 88]],
  '7': [[25, 12], [75, 12], [50, 31], [25, 50], [75, 50], [25, 88], [75, 88]],
  '8': [[25, 12], [75, 12], [50, 31], [25, 50], [75, 50], [50, 69], [25, 88], [75, 88]],
  '9': [[25, 10], [75, 10], [25, 36.5], [75, 36.5], [50, 50], [25, 63.5], [75, 63.5], [25, 90], [75, 90]],
  '10': [[25, 10], [75, 10], [50, 23], [25, 36.5], [75, 36.5], [25, 63.5], [75, 63.5], [50, 77], [25, 90], [75, 90]],
}

const EMBLEM: Record<'J' | 'Q' | 'K', string> = {
  // crown
  K: 'M10 78 L 4 26 L 28 50 L 50 14 L 72 50 L 96 26 L 90 78 Z M10 84 H 90 V 94 H 10 Z',
  // tiara
  Q: 'M6 80 Q 50 40 94 80 L 90 92 Q 50 64 10 92 Z M50 10 L 58 34 L 50 52 L 42 34 Z M22 42 L 28 58 L 20 66 L 14 56 Z M78 42 L 86 56 L 80 66 L 72 58 Z',
  // plume / fleur
  J: 'M50 6 C 64 24, 64 44, 52 60 C 66 54, 80 58, 90 70 C 74 70, 62 74, 54 88 L 46 88 C 38 74, 26 70, 10 70 C 20 58, 34 54, 48 60 C 36 44, 36 24, 50 6 Z',
}

function Pip({ suit, x, y, size, flip }: { suit: Suit; x: number; y: number; size: number; flip: boolean }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      style={{
        position: 'absolute',
        left: `${x}%`,
        top: `${y}%`,
        transform: `translate(-50%, -50%)${flip ? ' rotate(180deg)' : ''}`,
      }}
      aria-hidden
    >
      <path d={SUIT_PATHS[suit]} fill={suitColor(suit)} />
    </svg>
  )
}

function Corner({ rank, suit, w }: { rank: Rank; suit: Suit; w: number }) {
  const label = RANK_LABEL[rank]
  const fs = w * (label.length > 1 ? 0.2 : 0.25)
  return (
    <div
      style={{
        position: 'absolute',
        left: w * 0.055,
        top: w * 0.05,
        width: w * 0.22,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        color: suitColor(suit),
        lineHeight: 1,
      }}
    >
      <span
        style={{
          fontWeight: 800,
          fontSize: fs,
          letterSpacing: label.length > 1 ? -fs * 0.04 : 0,
          fontFamily: 'var(--font-display)',
          fontVariantNumeric: 'lining-nums',
        }}
      >
        {label}
      </span>
      <svg viewBox="0 0 100 100" width={w * 0.17} height={w * 0.17} style={{ marginTop: w * 0.02 }} aria-hidden>
        <path d={SUIT_PATHS[suit]} fill={suitColor(suit)} />
      </svg>
    </div>
  )
}

interface Props {
  card: CardCode
  w: number
  /** Hide center art (cheaper; used when cards are heavily overlapped). */
  minimal?: boolean
}

/**
 * Whether the 7♠ is drawn as Shanta's special card (gold glow, shimmer, star). On by default; a game where the
 * 7♠ is an ordinary card wraps its table in `<SpecialSeven.Provider value={false}>`.
 */
export const SpecialSeven = createContext(true)

export const CardFace = memo(function CardFace({ card, w, minimal }: Props) {
  const { rank, suit } = parseCard(card)
  const h = w * 1.4
  const seven = useContext(SpecialSeven) && card === '7S'
  const pips = PIPS[rank]
  const color = suitColor(suit)
  return (
    <div
      className={seven ? 'seven-glow' : 'card-face'}
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: w * CARD_RADIUS,
        overflow: 'hidden',
        boxShadow: seven
          ? `inset 0 0 0 1.5px ${tok('accent')}, inset 0 0 0 3px ${alpha('card', 90)}, inset 0 0 ${w * 0.22}px ${alpha('accent', 55)}`
          : `inset 0 0 0 1px ${alpha('shade', 10)}`,
      }}
    >
      <Corner rank={rank} suit={suit} w={w} />
      <div style={{ position: 'absolute', inset: 0, transform: 'rotate(180deg)' }}>
        <Corner rank={rank} suit={suit} w={w} />
      </div>
      {!minimal && (
        <div
          style={{
            position: 'absolute',
            left: w * 0.27,
            right: w * 0.27,
            top: h * 0.12,
            bottom: h * 0.12,
          }}
        >
          {pips &&
            pips.map(([x, y], i) => <Pip key={i} suit={suit} x={x} y={y} size={w * 0.2} flip={y > 55} />)}
          {rank === 'A' && (
            <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>
              <div
                style={{
                  width: w * 0.42,
                  height: w * 0.42,
                  borderRadius: '50%',
                  display: 'grid',
                  placeItems: 'center',
                  boxShadow: `0 0 0 1px ${fade(color, 20)}, 0 0 0 ${w * 0.03}px ${alpha('card', 60)}, 0 0 0 ${w * 0.035}px ${fade(color, 13)}`,
                }}
              >
                <svg viewBox="0 0 100 100" width={w * 0.3} height={w * 0.3} aria-hidden>
                  <path d={SUIT_PATHS[suit]} fill={color} />
                </svg>
              </div>
            </div>
          )}
          {(rank === 'J' || rank === 'Q' || rank === 'K') && (
            <div
              style={{
                position: 'absolute',
                inset: `0 ${-w * 0.03}px`,
                borderRadius: w * 0.05,
                background: `linear-gradient(160deg, ${tok('court-hi')} 0%, ${tok('court-lo')} 100%)`,
                boxShadow: `inset 0 0 0 1px ${fade(color, 33)}, inset 0 0 0 ${w * 0.025}px ${tok('card')}, inset 0 0 0 ${w * 0.03}px ${alpha('accent-lo', 55)}`,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: w * 0.01,
              }}
            >
              <svg viewBox="0 0 100 100" width={w * 0.2} height={w * 0.2} aria-hidden>
                <path d={EMBLEM[rank]} fill={tok('accent-lo')} />
              </svg>
              <span
                style={{
                  fontFamily: 'var(--font-display)',
                  fontWeight: 900,
                  fontSize: w * 0.34,
                  lineHeight: 0.9,
                  color,
                }}
              >
                {RANK_LABEL[rank]}
              </span>
              <svg viewBox="0 0 100 100" width={w * 0.13} height={w * 0.13} aria-hidden>
                <path d={SUIT_PATHS[suit]} fill={color} />
              </svg>
            </div>
          )}
        </div>
      )}
      {seven && (
        <svg
          viewBox="0 0 100 100"
          width={w * 0.13}
          height={w * 0.13}
          style={{ position: 'absolute', left: '50%', bottom: h * 0.025, transform: 'translateX(-50%)' }}
          aria-hidden
        >
          <path d="M50 4 L61 39 L97 39 L68 60 L79 95 L50 74 L21 95 L32 60 L3 39 L39 39 Z" fill={tok('accent-lo')} />
        </svg>
      )}
    </div>
  )
})
