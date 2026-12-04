// Catalog tiles on the home screen. The art and the title share `layoutId`s with the game page hero,
// so opening a game morphs the tile into the page (MotionConfig reducedMotion="user" turns it into a cut).
import { motion } from 'motion/react'
import { useState } from 'react'
import type { CatalogEntry } from '../../games/registry'
import { PlayingCard } from '../cards/PlayingCard'
import { navigate } from '../../lib/router'
import { playersLabel } from '../../lib/format'

export const artLayoutId = (id: string) => `game-art-${id}`
export const titleLayoutId = (id: string) => `game-title-${id}`

const SPRING = { type: 'spring', stiffness: 260, damping: 26 } as const

export function GameTile({ entry, index = 0, wide }: { entry: CatalogEntry; index?: number; wide?: boolean }) {
  const { client: g, available, players } = entry
  const [active, setActive] = useState(false)
  return (
    <motion.button
      type="button"
      onClick={() => navigate(`/play/${g.id}`)}
      onHoverStart={() => setActive(true)}
      onHoverEnd={() => setActive(false)}
      onFocus={() => setActive(true)}
      onBlur={() => setActive(false)}
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      whileHover={{ y: -4 }}
      whileTap={{ scale: 0.98 }}
      transition={{ ...SPRING, delay: 0.12 + index * 0.08 }}
      aria-label={`${g.title}: ${g.tagline}`}
      className="glass group relative flex w-full flex-col overflow-hidden rounded-[28px] text-left transition-shadow duration-300 hover:shadow-[var(--shadow-panel)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/70"
    >
      {/* Art stage: a warm pool of light in the game's accent under the fan. */}
      <div
        className={`relative flex items-center justify-center overflow-hidden pt-3 ${wide ? 'h-[208px]' : 'h-[172px]'}`}
        style={{
          background: `radial-gradient(70% 85% at 50% 100%, color-mix(in srgb, ${g.accent} 26%, transparent), transparent 72%)`,
        }}
      >
        <motion.div
          aria-hidden
          className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
          style={{ background: `radial-gradient(50% 60% at 50% 100%, color-mix(in srgb, ${g.accent} 30%, transparent), transparent)` }}
          animate={{ opacity: active ? 1 : 0.45 }}
          transition={{ duration: 0.4 }}
        />
        <motion.div layoutId={artLayoutId(g.id)} transition={SPRING} className="relative">
          <g.Art w={wide ? 64 : 56} live active={active} />
        </motion.div>
      </div>

      <div className="relative px-5 pb-5 pt-3">
        <div className="flex items-end justify-between gap-3">
          <motion.h3
            layoutId={titleLayoutId(g.id)}
            transition={SPRING}
            className="font-display text-[30px] font-black leading-none"
            style={{ color: g.accent }}
          >
            {g.title}
          </motion.h3>
          <span className="mb-0.5 shrink-0 rounded-full bg-chip px-2.5 py-1 text-xs font-bold text-fg/85 tabular">
            {playersLabel(players.min, players.max)}
          </span>
        </div>
        <p className="mt-2 text-[15px] leading-snug text-fg-muted">{g.tagline}</p>
        <div className="mt-3 flex items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap gap-1.5">
            {g.facts.map((f) => (
              <span key={f} className="rounded-full border border-line/10 px-2 py-0.5 text-[11.5px] font-semibold text-fg/70">
                {f}
              </span>
            ))}
          </div>
          <span
            className={`flex h-10 shrink-0 items-center gap-1 rounded-full pl-4 pr-3 text-sm font-extrabold transition-colors ${
              available ? 'bg-accent text-accent-fg group-hover:bg-accent-hi' : 'bg-chip text-fg/70'
            }`}
            aria-hidden
          >
            {available ? 'Грати' : 'Скоро'}
            {available && (
              <motion.svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                animate={{ x: active ? 3 : 0 }}
                transition={{ type: 'spring', stiffness: 500, damping: 25 }}
              >
                <path d="m9 6 6 6-6 6" />
              </motion.svg>
            )}
          </span>
        </div>
      </div>
    </motion.button>
  )
}

/** The «more games are coming» tile: face-down cards, no fake titles. */
export function ComingSoonTile({ index = 0, wide }: { index?: number; wide?: boolean }) {
  const [active, setActive] = useState(false)
  return (
    <motion.div
      initial={{ opacity: 0, y: 24, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING, delay: 0.12 + index * 0.08 }}
      onHoverStart={() => setActive(true)}
      onHoverEnd={() => setActive(false)}
      className={`relative flex overflow-hidden rounded-[28px] border border-dashed border-line/15 bg-haze/[0.03] ${
        wide ? 'flex-col items-center justify-center px-6 py-8 text-center' : 'items-center gap-4 px-5 py-4'
      }`}
    >
      <div className={`relative shrink-0 ${wide ? 'mb-5 h-[96px] w-[120px]' : 'h-[64px] w-[78px]'}`} aria-hidden>
        {[0, 1, 2].map((i) => {
          const k = i - 1
          const w = wide ? 56 : 38
          return (
            <motion.div
              key={i}
              className="absolute left-1/2 top-0"
              style={{ marginLeft: -w / 2, transformOrigin: '50% 150%', zIndex: i }}
              animate={{ rotate: k * (active ? 18 : 11), y: Math.abs(k) * 3 + (k === 0 && active ? -6 : 0) }}
              transition={{ type: 'spring', stiffness: 220, damping: 18 }}
            >
              <PlayingCard card={null} faceUp={false} w={w} shadow="md" />
            </motion.div>
          )
        })}
        <span
          className="absolute left-1/2 top-[38%] z-10 grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-night/70 font-display font-black text-accent-hi ring-1 ring-accent/40"
          style={{ width: wide ? 30 : 22, height: wide ? 30 : 22, fontSize: wide ? 17 : 13 }}
        >
          ?
        </span>
      </div>
      <div className="min-w-0">
        <div className={`font-display font-extrabold text-fg ${wide ? 'text-xl' : 'text-[17px]'}`}>Нові ігри скоро</div>
      </div>
    </motion.div>
  )
}
