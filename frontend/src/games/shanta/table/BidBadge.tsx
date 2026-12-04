import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState, type ReactNode } from 'react'

interface Props {
  bid: number | null
  taken: number
  hasBids: boolean
  size?: 'sm' | 'md'
}

/** Trick highlight (0.38 s → 1.05 s) + sweep (0.45 s): the bump lands as the cards arrive. */
export const BUMP_DELAY = 1.4

/** Bump + amber flash when `taken` grows; delayed so it lands when the trick sweep reaches the seat. */
function Bump({ taken, children }: { taken: number; children: ReactNode }) {
  const [seen, setSeen] = useState(taken)
  const grew = taken > seen
  useEffect(() => {
    if (taken === seen) return
    const t = setTimeout(() => setSeen(taken), taken > seen ? 2000 : 0)
    return () => clearTimeout(t)
  }, [taken, seen])
  return (
    <motion.span
      className="relative inline-flex rounded-full"
      animate={grew ? { scale: [1, 1.34, 0.94, 1] } : { scale: 1 }}
      transition={grew ? { duration: 0.5, delay: BUMP_DELAY, times: [0, 0.35, 0.7, 1] } : { duration: 0.2 }}
    >
      {children}
      {grew && (
        <motion.span
          className="pointer-events-none absolute inset-0 rounded-full"
          initial={{ opacity: 0 }}
          animate={{ opacity: [0, 0.9, 0] }}
          transition={{ duration: 0.7, delay: BUMP_DELAY, times: [0, 0.2, 1] }}
          style={{ boxShadow: '0 0 0 2px var(--color-accent), 0 0 14px 3px color-mix(in srgb, var(--color-accent) 70%, transparent)', background: 'color-mix(in srgb, var(--color-accent) 30%, transparent)' }}
        />
      )}
    </motion.span>
  )
}

/** "X/Y" pill (taken / bid). Pops when the bid appears, bumps when a trick is taken.
 *  Colour only carries meaning: neutral while still collecting, mint when exactly on the bid,
 *  soft orange on overtricks. Most of the time the table stays calm and neutral. */
export function BidBadge({ bid, taken, hasBids, size = 'sm' }: Props) {
  const md = size === 'md'
  const text = md ? 'text-[13px] h-6 px-2' : 'text-[12px] h-5 px-1.5'
  const full = hasBids ? `взяв ${taken} / замовив ${bid ?? '–'}` : `взяв ${taken}`
  if (!hasBids) {
    return (
      <Bump taken={taken}>
        <span title={full} aria-label={full} className={`inline-flex items-center rounded-full bg-chip font-semibold tabular text-fg/85 ring-1 ring-line/10 ${text}`}>
          {taken}
        </span>
      </Bump>
    )
  }
  const tone =
    bid == null
      ? 'bg-chip ring-line/10 text-fg/60'
      : taken === bid
        ? 'bg-win/15 ring-win/40 text-win'
        : taken > bid
          ? 'bg-warn/15 ring-warn/40 text-warn'
          : 'bg-chip ring-line/15 text-fg'
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={bid == null ? 'none' : `b${bid}`}
        initial={{ scale: 0.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.6, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className="inline-flex"
      >
        {bid == null ? (
          <span className={`inline-flex items-center rounded-full font-semibold ring-1 ${tone} ${text}`} title="ще не замовив" aria-label="ще не замовив">
            <span className="tracking-widest">···</span>
          </span>
        ) : (
          <Bump taken={taken}>
            <span title={full} aria-label={full} className={`inline-flex items-center rounded-full font-bold tabular ring-1 transition-colors duration-500 ${tone} ${text}`}>
              <span>{taken}</span>
              <span className="mx-[1px] opacity-50" aria-hidden>/</span>
              <span className="opacity-80">{bid}</span>
            </span>
          </Bump>
        )}
      </motion.span>
    </AnimatePresence>
  )
}
