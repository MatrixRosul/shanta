// «Шантик» — the mascot of the sticker pack: a chubby little playing card with a face, arms and legs.
// Every sticker is Шантик + a pose/expression + a few props, all drawn in a 160×160 viewBox.
import type { ReactNode } from 'react'
import type { Suit } from '../../protocol'
import { SUIT_PATHS } from '../cards/SuitIcon'

/** Sticker palette — theme tokens only (see src/index.css). */
export const P = {
  out: 'var(--color-ava-fg)', // outline (deep dusk)
  cream: 'var(--color-card)',
  white: 'var(--color-haze)',
  amber: 'var(--color-accent)',
  amberHi: 'var(--color-accent-hi)',
  amberLo: 'var(--color-accent-lo)',
  lav: 'var(--color-ava-2)',
  pink: 'var(--color-ava-3)',
  mint: 'var(--color-ava-4)',
  peach: 'var(--color-ava-5)',
  sky: 'var(--color-ava-6)',
  red: 'var(--color-suit-red)',
  ink: 'var(--color-suit-black)',
  dusk: 'var(--color-back)',
  duskHi: 'var(--color-back-hi)',
  duskLo: 'var(--color-back-lo)',
} as const

export const SW = 4 // outline width in viewBox units (≈3px at 120px)

export type Eyes = 'dot' | 'happy' | 'closed' | 'laugh' | 'wide' | 'wink' | 'bored' | 'none'
export type Mouth = 'smile' | 'grin' | 'laugh' | 'o' | 'open' | 'sad' | 'wobbly' | 'flat' | 'smirk' | 'cry' | 'none'
export type Brows = 'none' | 'worried' | 'angry' | 'raised' | 'proud'
export type Arms =
  | 'down'
  | 'up'
  | 'cheer'
  | 'shrug'
  | 'hug'
  | 'clap'
  | 'face'
  | 'hold'
  | 'watch'
  | 'wave'
  | 'hips'
  | 'belly'
export type Legs = 'stand' | 'jump' | 'wide'

type Seg = [number, number, number, number] // control x,y · hand x,y
const SHOULDER_L: [number, number] = [50, 80]
const SHOULDER_R: [number, number] = [110, 80]

const ARMS: Record<Arms, { l: Seg; r: Seg; front?: boolean }> = {
  down: { l: [40, 92, 37, 104], r: [120, 92, 123, 104] },
  up: { l: [34, 70, 28, 46], r: [126, 70, 132, 46] },
  cheer: { l: [40, 92, 37, 104], r: [130, 72, 134, 40] },
  shrug: { l: [32, 84, 28, 66], r: [128, 84, 132, 66] },
  hug: { l: [54, 104, 72, 98], r: [106, 104, 88, 98], front: true },
  clap: { l: [52, 108, 74, 96], r: [108, 108, 86, 96], front: true },
  face: { l: [40, 92, 37, 104], r: [126, 96, 100, 66], front: true },
  hold: { l: [50, 104, 64, 96], r: [110, 104, 96, 96], front: true },
  watch: { l: [56, 106, 94, 92], r: [120, 100, 106, 98], front: true },
  wave: { l: [40, 92, 37, 104], r: [130, 68, 134, 44] },
  hips: { l: [18, 84, 38, 102], r: [142, 84, 122, 102] },
  belly: { l: [52, 108, 70, 102], r: [108, 108, 90, 102], front: true },
}

function Arm({ from, seg }: { from: [number, number]; seg: Seg }) {
  const d = `M ${from[0]} ${from[1]} Q ${seg[0]} ${seg[1]} ${seg[2]} ${seg[3]}`
  return (
    <g>
      <path d={d} fill="none" stroke={P.out} strokeWidth={14} strokeLinecap="round" />
      <path d={d} fill="none" stroke={P.cream} strokeWidth={6.5} strokeLinecap="round" />
      <circle cx={seg[2]} cy={seg[3]} r={7.5} fill={P.cream} stroke={P.out} strokeWidth={SW * 0.85} />
    </g>
  )
}

function ArmsLayer({ pose }: { pose: Arms }) {
  const a = ARMS[pose]
  return (
    <>
      <Arm from={SHOULDER_L} seg={a.l} />
      <Arm from={SHOULDER_R} seg={a.r} />
    </>
  )
}

function LegsLayer({ legs }: { legs: Legs }) {
  const leg = (x: number, rot: number, h: number) => (
    <g transform={`rotate(${rot} ${x + 7} 108)`}>
      <rect x={x - 1} y={100} width={16} height={h} rx={8} fill={P.cream} stroke={P.out} strokeWidth={SW} />
      <ellipse cx={x + 7 + (rot < 0 ? -2 : rot > 0 ? 2 : 0)} cy={100 + h - 3} rx={10.5} ry={6.5} fill={P.cream} stroke={P.out} strokeWidth={SW} />
    </g>
  )
  if (legs === 'jump')
    return (
      <>
        {leg(60, 24, 22)}
        {leg(86, -24, 22)}
      </>
    )
  if (legs === 'wide')
    return (
      <>
        {leg(58, 14, 26)}
        {leg(88, -14, 26)}
      </>
    )
  return (
    <>
      {leg(60, 0, 26)}
      {leg(86, 0, 26)}
    </>
  )
}

const EYE_L: [number, number] = [69, 60]
const EYE_R: [number, number] = [91, 60]

function Eye({ kind, at, side }: { kind: Eyes; at: [number, number]; side: 'l' | 'r' }) {
  const [x, y] = at
  const stroke = { fill: 'none', stroke: P.out, strokeWidth: 3.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (kind) {
    case 'dot':
      return (
        <g>
          <ellipse cx={x} cy={y} rx={3.8} ry={4.8} fill={P.out} />
          <circle cx={x - 1.2} cy={y - 1.8} r={1.3} fill={P.white} />
        </g>
      )
    case 'happy':
      return <path d={`M ${x - 5} ${y + 2} Q ${x} ${y - 6} ${x + 5} ${y + 2}`} {...stroke} />
    case 'closed':
      return <path d={`M ${x - 5} ${y - 1} Q ${x} ${y + 5} ${x + 5} ${y - 1}`} {...stroke} />
    case 'laugh':
      return side === 'l' ? (
        <path d={`M ${x - 4} ${y - 5} L ${x + 3} ${y} L ${x - 4} ${y + 5}`} {...stroke} />
      ) : (
        <path d={`M ${x + 4} ${y - 5} L ${x - 3} ${y} L ${x + 4} ${y + 5}`} {...stroke} />
      )
    case 'wide':
      return (
        <g>
          <circle cx={x} cy={y} r={7.5} fill={P.white} stroke={P.out} strokeWidth={3} />
          <circle cx={x} cy={y + 0.5} r={3.4} fill={P.out} />
          <circle cx={x - 1} cy={y - 1} r={1.1} fill={P.white} />
        </g>
      )
    case 'wink':
      return side === 'l' ? <Eye kind="happy" at={at} side={side} /> : <Eye kind="dot" at={at} side={side} />
    case 'bored':
      return (
        <g>
          <ellipse cx={x} cy={y + 1.5} rx={3.8} ry={3.2} fill={P.out} />
          <path d={`M ${x - 6} ${y} L ${x + 6} ${y}`} {...stroke} />
        </g>
      )
    default:
      return null
  }
}

function MouthShape({ kind }: { kind: Mouth }) {
  const stroke = { fill: 'none', stroke: P.out, strokeWidth: 3.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (kind) {
    case 'smile':
      return <path d="M 74 72 Q 80 79 86 72" {...stroke} />
    case 'grin':
      return (
        <g>
          <path d="M 72 70 Q 80 86 88 70 Z" fill={P.out} stroke={P.out} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M 75.5 77 Q 80 74 84.5 77 Q 80 82 75.5 77 Z" fill={P.pink} />
        </g>
      )
    case 'laugh':
      return (
        <g>
          <path d="M 69 69 Q 80 93 91 69 Z" fill={P.out} stroke={P.out} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M 73.5 80 Q 80 75 86.5 80 Q 80 87 73.5 80 Z" fill={P.pink} />
        </g>
      )
    case 'o':
      return <ellipse cx={80} cy={75} rx={4} ry={5} fill={P.out} />
    case 'open':
      return (
        <g>
          <ellipse cx={80} cy={79} rx={6.5} ry={9.5} fill={P.out} />
          <ellipse cx={80} cy={84} rx={4} ry={3} fill={P.pink} />
        </g>
      )
    case 'sad':
      return <path d="M 74 78 Q 80 71 86 78" {...stroke} />
    case 'cry':
      return (
        <g>
          <path d="M 71 81 Q 80 68 89 81 Z" fill={P.out} stroke={P.out} strokeWidth={2.4} strokeLinejoin="round" />
          <path d="M 75 80 Q 80 77 85 80 Z" fill={P.pink} />
        </g>
      )
    case 'wobbly':
      return <path d="M 71 76 q 2.25 -3 4.5 0 t 4.5 0 t 4.5 0 t 4.5 0" {...stroke} strokeWidth={3} />
    case 'flat':
      return <path d="M 74 75 L 86 75" {...stroke} />
    case 'smirk':
      return <path d="M 73 74 Q 81 79 87 70" {...stroke} />
    default:
      return null
  }
}

function BrowsShape({ kind }: { kind: Brows }) {
  const s = { fill: 'none', stroke: P.out, strokeWidth: 3.2, strokeLinecap: 'round' as const }
  switch (kind) {
    case 'worried':
      return (
        <g>
          <path d="M 63 51 L 73 47" {...s} />
          <path d="M 87 47 L 97 51" {...s} />
        </g>
      )
    case 'angry':
      return (
        <g>
          <path d="M 63 47 L 73 51" {...s} />
          <path d="M 87 51 L 97 47" {...s} />
        </g>
      )
    case 'raised':
      return (
        <g>
          <path d="M 63 48 Q 69 42 75 47" {...s} />
          <path d="M 85 47 Q 91 42 97 48" {...s} />
        </g>
      )
    case 'proud':
      return (
        <g>
          <path d="M 63 50 Q 68 46 74 49" {...s} />
          <path d="M 86 49 Q 92 46 97 50" {...s} />
        </g>
      )
    default:
      return null
  }
}

export function SuitMark({ suit, x, y, size, rotate = 0 }: { suit: Suit; x: number; y: number; size: number; rotate?: number }) {
  const red = suit === 'H' || suit === 'D'
  return (
    <path
      d={SUIT_PATHS[suit]}
      fill={red ? P.red : P.ink}
      transform={`translate(${x} ${y}) rotate(${rotate} ${size / 2} ${size / 2}) scale(${size / 100})`}
    />
  )
}

export interface ShantikProps {
  eyes?: Eyes
  mouth?: Mouth
  brows?: Brows
  arms?: Arms
  legs?: Legs
  suit?: Suit
  /** Body tilt in degrees (around the body centre). */
  tilt?: number
  dx?: number
  dy?: number
  blush?: boolean
  /** Drawn behind Шантик (in sticker space). */
  behind?: ReactNode
  /** Drawn on the face, under the arms (glasses, tears…), in body space. */
  face?: ReactNode
  /** Drawn on top of everything, in body space (things held in the hands go here). */
  front?: ReactNode
  /** Drawn between body and front arms (things hugged / held against the body). */
  held?: ReactNode
}

export function Shantik({
  eyes = 'dot',
  mouth = 'smile',
  brows = 'none',
  arms = 'down',
  legs = 'stand',
  suit = 'H',
  tilt = 0,
  dx = 0,
  dy = 0,
  blush = true,
  behind,
  face,
  front,
  held,
}: ShantikProps) {
  const a = ARMS[arms]
  return (
    <g>
      {behind}
      <g transform={`translate(${dx} ${dy}) rotate(${tilt} 80 72)`}>
        <LegsLayer legs={legs} />
        {!a.front && <ArmsLayer pose={arms} />}
        {/* body: a chubby card */}
        <rect x={42} y={22} width={76} height={88} rx={22} fill={P.cream} stroke={P.out} strokeWidth={SW} />
        <rect x={48} y={28} width={64} height={76} rx={16} fill="none" stroke={P.amber} strokeOpacity={0.45} strokeWidth={1.6} />
        <SuitMark suit={suit} x={51} y={32} size={12} />
        <SuitMark suit={suit} x={97} y={89} size={12} rotate={180} />
        {/* face */}
        {blush && (
          <g opacity={0.85}>
            <ellipse cx={60} cy={70} rx={6.5} ry={3.8} fill={P.pink} />
            <ellipse cx={100} cy={70} rx={6.5} ry={3.8} fill={P.pink} />
          </g>
        )}
        <Eye kind={eyes} at={EYE_L} side="l" />
        <Eye kind={eyes} at={EYE_R} side="r" />
        <BrowsShape kind={brows} />
        <MouthShape kind={mouth} />
        {face}
        {held}
        {a.front && <ArmsLayer pose={arms} />}
        {front}
      </g>
    </g>
  )
}

// ---------- shared props ----------

/** Four-point sparkle. */
export function Sparkle({ x, y, r = 8, fill = P.amber }: { x: number; y: number; r?: number; fill?: string }) {
  const k = r * 0.28
  return (
    <path
      d={`M ${x} ${y - r} Q ${x + k} ${y - k} ${x + r} ${y} Q ${x + k} ${y + k} ${x} ${y + r} Q ${x - k} ${y + k} ${x - r} ${y} Q ${x - k} ${y - k} ${x} ${y - r} Z`}
      fill={fill}
      stroke={P.out}
      strokeWidth={2.6}
      strokeLinejoin="round"
    />
  )
}

/** Teardrop pointing up, centred at (x, y). */
export function Drop({ x, y, s = 1, fill = P.sky, rotate = 0 }: { x: number; y: number; s?: number; fill?: string; rotate?: number }) {
  return (
    <path
      transform={`translate(${x} ${y}) rotate(${rotate}) scale(${s})`}
      d="M 0 -9 C 4 -3 6.5 0.5 6.5 3.5 A 6.5 6.5 0 0 1 -6.5 3.5 C -6.5 0.5 -4 -3 0 -9 Z"
      fill={fill}
      stroke={P.out}
      strokeWidth={2.6 / s}
      strokeLinejoin="round"
    />
  )
}

/** Small playing card prop. */
export function MiniCard({
  x,
  y,
  w = 26,
  rotate = 0,
  suit = 'S',
  label,
  glow,
}: {
  x: number
  y: number
  w?: number
  rotate?: number
  suit?: Suit
  label?: string
  glow?: boolean
}) {
  const h = w * 1.4
  const red = suit === 'H' || suit === 'D'
  return (
    <g transform={`rotate(${rotate} ${x + w / 2} ${y + h / 2})`}>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={w * 0.18}
        fill={P.cream}
        stroke={glow ? P.amber : P.out}
        strokeWidth={glow ? 9 : 3}
      />
      {glow && <rect x={x} y={y} width={w} height={h} rx={w * 0.18} fill="none" stroke={P.out} strokeWidth={3} />}
      {label && (
        <text
          x={x + w * 0.16}
          y={y + w * 0.42}
          fontSize={w * 0.38}
          fontWeight={900}
          fill={red ? P.red : P.ink}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          {label}
        </text>
      )}
      <SuitMark suit={suit} x={x + w * 0.28} y={y + h * 0.42} size={w * 0.44} />
    </g>
  )
}

/** Short motion/emphasis strokes radiating from (x, y). */
export function Burst({ x, y, r1 = 14, r2 = 22, angles, color = P.amber }: { x: number; y: number; r1?: number; r2?: number; angles: number[]; color?: string }) {
  return (
    <g>
      {angles.map((a) => {
        const t = (a * Math.PI) / 180
        return (
          <g key={a}>
            <path
              d={`M ${x + r1 * Math.cos(t)} ${y + r1 * Math.sin(t)} L ${x + r2 * Math.cos(t)} ${y + r2 * Math.sin(t)}`}
              stroke={P.out}
              strokeWidth={7}
              strokeLinecap="round"
            />
            <path
              d={`M ${x + r1 * Math.cos(t)} ${y + r1 * Math.sin(t)} L ${x + r2 * Math.cos(t)} ${y + r2 * Math.sin(t)}`}
              stroke={color}
              strokeWidth={3}
              strokeLinecap="round"
            />
          </g>
        )
      })}
    </g>
  )
}
