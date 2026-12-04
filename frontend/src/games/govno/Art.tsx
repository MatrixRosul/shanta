// Govno's eager bits (entry chunk — keep light): the palm used for slaps, the cover art and the badge mark.
import { useId } from 'react'
import { motion } from 'motion/react'
import { PlayingCard } from '../../components/cards/PlayingCard'
import type { GameArtProps } from '../types'

/** Digits of a chunky cartoon right hand seen from the back (fingers up, thumb left): base, length, width, tilt (°). */
const DIGITS: { x: number; y: number; l: number; w: number; r: number }[] = [
  { x: 28, y: 80, l: 27, w: 17, r: -58 }, // thumb
  { x: 34, y: 57, l: 35, w: 16, r: -13 },
  { x: 50, y: 54, l: 41, w: 16.5, r: -2 },
  { x: 65.5, y: 57, l: 37, w: 16, r: 9 },
  { x: 78, y: 65, l: 27, w: 14, r: 21 },
]
const PALM_PATH = 'M24 63C24 51 32 46 42 46L68 46C79 46 85.5 53 84.5 64L82.5 92C81.5 104 72 110 60 110L46 110C33 110 24 102 24 90Z'
const SKIN = '#ffd3a6'
const SKIN_SHADE = '#f1a46c'
const INK = '#2b1d33'

/** Width → height of the {@link Palm} box, and where the middle of the palm sits in it (0..1), for placing it. */
export const PALM_ASPECT = 136 / 108
export const PALM_CENTER = { x: 60 / 108, y: 80 / 136 }

function Silhouette() {
  return (
    <>
      {DIGITS.map((d, i) => (
        <rect
          key={i}
          x={-d.w / 2}
          y={-d.l}
          width={d.w}
          height={d.l + 10}
          rx={d.w / 2}
          transform={`translate(${d.x} ${d.y}) rotate(${d.r})`}
        />
      ))}
      <path d={PALM_PATH} />
    </>
  )
}

/**
 * A chunky cartoon hand from above — fingers up, thumb left, a sleeve cuff at the wrist: thick ink outline, flat
 * two-tone skin, glossy fingertips. The skin is the same for everyone; `color` (a player's avatar colour) is the cuff.
 */
export function Palm({ size, color, className }: { size: number; color: string; className?: string }) {
  const clip = useId()
  return (
    <svg width={size} height={size * PALM_ASPECT} viewBox="-8 -2 108 136" className={className} aria-hidden>
      <defs>
        <clipPath id={clip}>
          <Silhouette />
        </clipPath>
      </defs>
      {/* sleeve cuff */}
      <rect x="31" y="99" width="46" height="31" rx="9" fill={color} stroke={INK} strokeWidth="6" />
      <rect x="34" y="111" width="40" height="5" rx="2.5" fill="#fff" opacity="0.45" />
      {/* ink outline, shaded skin, then the lit skin shifted up-left inside the silhouette (cel shading) */}
      <g fill={INK} stroke={INK} strokeWidth="9" strokeLinejoin="round">
        <Silhouette />
      </g>
      <g fill={SKIN_SHADE}>
        <Silhouette />
      </g>
      <g clipPath={`url(#${clip})`}>
        <g fill={SKIN} transform="translate(-3 -3.5)">
          <Silhouette />
        </g>
      </g>
      {/* gaps between the fingers, and glossy fingertips */}
      {DIGITS.slice(1).map((d, i) => (
        <g key={i} transform={`translate(${d.x} ${d.y}) rotate(${d.r})`}>
          <rect x={-d.w / 2 + 3.5} y={-d.l + 3} width={3.6} height={d.l * 0.32} rx={1.8} fill="#fff" opacity="0.7" />
        </g>
      ))}
      <path d="M58.5 50V60M42 52.5L43 61M73 55L71.5 63" stroke={INK} strokeWidth="2.6" strokeLinecap="round" opacity="0.55" />
    </svg>
  )
}

/** The pile on the cover: J♣ thrown onto J♠ — a match — with cards underneath. */
const PILE: { card: string; x: number; y: number; r: number }[] = [
  { card: '8D', x: -0.5, y: 0.06, r: -16 },
  { card: 'QH', x: 0.42, y: 0.1, r: 13 },
  { card: 'JS', x: -0.12, y: 0.02, r: -5 },
  { card: 'JC', x: 0.18, y: -0.04, r: 9 },
]

/**
 * Govno's cover: a scattered pile (the top two cards match) and a palm slapping it.
 * `intro` drops the cards and then the hand; `live` makes the hand lift and slap again from time to time;
 * `active` (tile hover) raises the hand, ready to strike.
 */
export function GovnoArt({ w = 70, live, intro = true, active }: GameArtProps) {
  const H = w * 1.75
  const palm = w * 1.05
  return (
    <div className="relative mx-auto" style={{ width: w * 3.4, height: H }}>
      {PILE.map((c, i) => (
        <motion.div
          key={c.card}
          className="absolute left-1/2 top-1/2"
          style={{
            marginLeft: -w / 2 + c.x * w,
            marginTop: (-w * 1.4) / 2 + c.y * w + w * 0.12,
            zIndex: i,
          }}
          initial={intro ? { y: -w * 0.8, opacity: 0, rotate: c.r * 2.2, scale: 1.12 } : false}
          animate={{
            y: 0,
            opacity: 1,
            rotate: c.r + (active ? Math.sign(c.r) * 3 : 0),
            scale: 1,
          }}
          transition={{
            delay: intro ? 0.12 + i * 0.09 : 0,
            type: 'spring',
            stiffness: 260,
            damping: 20,
          }}
        >
          <PlayingCard card={c.card} w={w} shadow={i === PILE.length - 1 ? 'lg' : 'md'} />
        </motion.div>
      ))}
      <motion.div
        className="absolute left-1/2 top-1/2"
        style={{
          marginLeft: -palm * 0.08,
          marginTop: -palm * 0.72,
          zIndex: 10,
          filter: 'drop-shadow(0 10px 14px color-mix(in srgb, var(--color-shade) 45%, transparent))',
        }}
        initial={intro ? { y: -w * 1.1, opacity: 0, scale: 1.3, rotate: 24 } : false}
        animate={{
          y: active ? -w * 0.16 : 0,
          scale: active ? 1.1 : 1,
          opacity: 1,
          rotate: active ? 22 : 14,
        }}
        transition={{
          delay: intro ? 0.62 : 0,
          type: 'spring',
          stiffness: 420,
          damping: 18,
        }}
      >
        {/* idle: every few seconds the hand lifts and slaps again */}
        <motion.div
          animate={live && !active ? { y: [0, 0, -w * 0.2, 0, 0], scale: [1, 1, 1.1, 1, 1] } : { y: 0, scale: 1 }}
          transition={
            live && !active
              ? {
                  duration: 3.4,
                  times: [0, 0.6, 0.78, 0.86, 1],
                  repeat: Infinity,
                  ease: 'easeInOut',
                  delay: intro ? 1.2 : 0,
                }
              : { duration: 0.2 }
          }
        >
          <Palm size={palm} color="var(--color-accent)" />
        </motion.div>
      </motion.div>
    </div>
  )
}

/** Tiny badge mark: a palm on a card. */
export function GovnoMark({ size }: { size: number }) {
  return (
    <span
      className="grid shrink-0 place-items-center rounded-[28%] bg-card shadow-[var(--shadow-card-sm)]"
      style={{ width: size * 0.78, height: size }}
      aria-hidden
    >
      <Palm size={size * 0.62} color="var(--color-accent-lo)" />
    </span>
  )
}
