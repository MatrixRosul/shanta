// Sticker pack registry — the single source of truth for sticker ids, captions and art.
// The ids MUST match STICKERS in backend/app/rooms.py (the server rejects unknown ids).
import { useId, type ComponentType } from 'react'
import type { TargetAndTransition, Transition } from 'motion/react'
import {
  ClapArt,
  CryArt,
  DarkArt,
  FacepalmArt,
  HurryArt,
  LolArt,
  LuckArt,
  SevenArt,
  SweatArt,
  TrumpArt,
  WowArt,
  YesArt,
} from './art'
import { P } from './Shantik'

export interface StickerDef {
  id: string
  caption: string
  Art: ComponentType
  /** Ribbon colour behind the caption. */
  ribbon: 'amber' | 'lav'
  /** Looping idle motion while the sticker is shown at the table. */
  idle: { animate: TargetAndTransition; transition: Transition }
}

const loop = (duration: number, extra: Transition = {}): Transition => ({
  duration,
  repeat: Infinity,
  ease: 'easeInOut',
  ...extra,
})

export const STICKERS: StickerDef[] = [
  { id: 'yes', caption: 'Є!', Art: YesArt, ribbon: 'amber', idle: { animate: { y: [0, -12, 0], scaleY: [1, 1.04, 0.96, 1] }, transition: loop(0.6) } },
  { id: 'lol', caption: 'Ха-ха', Art: LolArt, ribbon: 'lav', idle: { animate: { rotate: [-6, 6, -6] }, transition: loop(0.45) } },
  { id: 'wow', caption: 'Ого!', Art: WowArt, ribbon: 'amber', idle: { animate: { scale: [1, 1.08, 1] }, transition: loop(0.9) } },
  { id: 'cry', caption: 'Недобір…', Art: CryArt, ribbon: 'lav', idle: { animate: { x: [-1.5, 1.5, -1.5] }, transition: loop(0.12, { ease: 'linear' }) } },
  { id: 'sweat', caption: 'Перебір', Art: SweatArt, ribbon: 'lav', idle: { animate: { rotate: [-3, 3, -3], y: [0, 2, 0] }, transition: loop(0.7) } },
  { id: 'seven', caption: '7♠ моя', Art: SevenArt, ribbon: 'amber', idle: { animate: { scale: [1, 1.05, 1], filter: ['brightness(1)', 'brightness(1.12)', 'brightness(1)'] }, transition: loop(1.1) } },
  { id: 'dark', caption: 'Темню', Art: DarkArt, ribbon: 'lav', idle: { animate: { rotate: [0, -4, 0], y: [0, -3, 0] }, transition: loop(1.4) } },
  { id: 'trump', caption: 'Козир!', Art: TrumpArt, ribbon: 'amber', idle: { animate: { y: [0, -5, 0], rotate: [0, 2, 0] }, transition: loop(1) } },
  { id: 'hurry', caption: 'Ну ходи вже', Art: HurryArt, ribbon: 'lav', idle: { animate: { rotate: [0, 0, -3, 3, 0] }, transition: loop(0.8) } },
  { id: 'clap', caption: 'Респект', Art: ClapArt, ribbon: 'amber', idle: { animate: { scale: [1, 1.05, 1] }, transition: loop(0.32) } },
  { id: 'facepalm', caption: 'Ой-йой', Art: FacepalmArt, ribbon: 'lav', idle: { animate: { rotate: [0, -5, 0], y: [0, 2, 0] }, transition: loop(1.6) } },
  { id: 'luck', caption: 'Щастить!', Art: LuckArt, ribbon: 'amber', idle: { animate: { rotate: [-4, 4, -4] }, transition: loop(1.2) } },
]

export const STICKER_BY_ID: Record<string, StickerDef> = Object.fromEntries(STICKERS.map((s) => [s.id, s]))

/**
 * A die-cut sticker: art + thick cream border around the silhouette + soft drop shadow + caption ribbon.
 * Square; `size` in CSS px.
 */
export function Sticker({ id, size = 96, caption = true }: { id: string; size?: number; caption?: boolean }) {
  const def = STICKER_BY_ID[id]
  const fid = `stk${useId().replace(/[^a-zA-Z0-9]/g, '')}`
  if (!def) return null
  const { Art } = def
  const text = def.caption
  const fs = Math.min(25, 132 / (text.length * 0.6))
  const w = Math.min(150, text.length * fs * 0.6 + 26)
  const ribbonFill = def.ribbon === 'amber' ? P.amber : P.lav
  return (
    <svg width={size} height={size} viewBox="0 0 160 160" role="img" aria-label={text} style={{ overflow: 'visible', display: 'block' }}>
      <defs>
        <filter id={fid} x="-20%" y="-20%" width="140%" height="140%" colorInterpolationFilters="sRGB">
          <feMorphology in="SourceAlpha" operator="dilate" radius={6} result="fat" />
          <feFlood style={{ floodColor: 'var(--color-card)' }} result="c" />
          <feComposite in="c" in2="fat" operator="in" result="border" />
          <feGaussianBlur in="fat" stdDeviation={4} result="blur" />
          <feOffset in="blur" dy={4} result="off" />
          <feFlood style={{ floodColor: 'var(--color-shade)', floodOpacity: 0.45 }} />
          <feComposite in2="off" operator="in" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="border" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter={`url(#${fid})`}>
        <g transform={caption ? 'translate(10 2) scale(0.875)' : undefined}>
          <Art />
        </g>
        {caption && (
          <g transform="rotate(-4 80 140)">
            <rect x={80 - w / 2} y={124} width={w} height={30} rx={15} fill={ribbonFill} stroke={P.out} strokeWidth={4} />
            <text
              x={80}
              y={139.5}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={fs}
              fontWeight={900}
              fill={P.out}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {text}
            </text>
          </g>
        )}
      </g>
    </svg>
  )
}
