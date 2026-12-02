import { AnimatePresence, motion } from 'motion/react'

interface Props {
  bid: number | null
  taken: number
  hasBids: boolean
  size?: 'sm' | 'md'
}

/** "bid / taken" pill. Pops when the bid appears; tints by how the deal is going. */
export function BidBadge({ bid, taken, hasBids, size = 'sm' }: Props) {
  const text = size === 'sm' ? 'text-[11px] h-5 px-1.5' : 'text-[13px] h-6 px-2'
  if (!hasBids) {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full bg-chip font-semibold tabular text-fg/85 ring-1 ring-line/10 ${text}`}>
        <TrickIcon /> {taken}
      </span>
    )
  }
  const tone =
    bid == null
      ? 'ring-line/10 text-fg/50'
      : taken === bid
        ? 'ring-win/50 text-win'
        : taken > bid
          ? 'ring-warn/50 text-warn'
          : 'ring-accent/35 text-accent-hi'
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.span
        key={bid == null ? 'none' : `b${bid}`}
        initial={{ scale: 0.3, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        exit={{ scale: 0.6, opacity: 0 }}
        transition={{ type: 'spring', stiffness: 520, damping: 18 }}
        className={`inline-flex items-center gap-0.5 rounded-full bg-chip font-semibold tabular ring-1 ${tone} ${text}`}
      >
        {bid == null ? (
          <span className="tracking-widest">···</span>
        ) : (
          <>
            <span>{bid}</span>
            <span className="opacity-40">/</span>
            <motion.span key={taken} initial={{ y: -4, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
              {taken}
            </motion.span>
          </>
        )}
      </motion.span>
    </AnimatePresence>
  )
}

function TrickIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <rect x="4" y="6" width="12" height="15" rx="2" />
      <path d="M8 3h10a2 2 0 012 2v13" />
    </svg>
  )
}
