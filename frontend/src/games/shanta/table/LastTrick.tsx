// Rules §6.1.6: a player may look at their OWN most recent taken trick in this deal (only they see it).
// The affordance lives on my taken pile (my strip): an "eye" badge; tap/click → the cards fan out of the pile
// into a small glass panel. Auto-closes after ~3 s, on any tap, or Esc.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { sevenLabel } from '../cards'
import type { TrickEntry } from '../protocol'
import { PlayingCard } from '../../../components/cards/PlayingCard'
import { SuitIcon } from '../../../components/cards/SuitIcon'
import { Avatar } from '../../../components/ui/Avatar'

const OPEN_MS = 3200

export function LastTrickPeek({
  trick,
  disabled,
  mySeat,
  who,
  cardW,
  children,
}: {
  trick: TrickEntry[] | null | undefined
  /** e.g. while a trick is being collected. */
  disabled: boolean
  mySeat: number | undefined
  who: (seat: number) => { id: string; name: string; bot?: boolean }
  /** Card width in the panel (~70% of the trick size). */
  cardW: number
  /** The pile itself. */
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const reduce = useReducedMotion()
  const can = !!trick && trick.length > 0 && !disabled
  const key = trick?.map((t) => t.card).join(',') ?? ''

  // Close when it can't be shown any more (new deal, collecting) or a newer trick replaces it.
  useEffect(() => {
    if (!can) setOpen(false)
  }, [can])
  useEffect(() => setOpen(false), [key])

  useEffect(() => {
    if (!open) return
    const t = setTimeout(() => setOpen(false), OPEN_MS)
    const close = () => setOpen(false)
    // A tap on the pile itself is handled by its own onClick (a real toggle); anything else closes the panel.
    const onDown = (e: PointerEvent) => {
      if (root.current && e.target instanceof Node && root.current.contains(e.target)) return
      close()
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    // Next tick, so the opening tap doesn't immediately close it.
    const t2 = setTimeout(() => window.addEventListener('pointerdown', onDown, true), 0)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      clearTimeout(t2)
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        disabled={!can}
        onClick={() => can && setOpen((o) => !o)}
        aria-label={can ? 'Переглянути останню взятку' : undefined}
        aria-expanded={open}
        title={can ? 'Остання взятка' : undefined}
        tabIndex={can ? 0 : -1}
        className={`group relative flex min-h-10 min-w-10 items-center justify-center rounded-xl p-1 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
          can ? 'cursor-pointer hover:bg-haze/8' : 'cursor-default'
        }`}
      >
        <span className={`block transition-transform duration-200 ${can ? 'group-hover:-translate-y-0.5' : ''}`}>{children}</span>
        <AnimatePresence>
          {can && (
            <motion.span
              key="eye"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 520, damping: 22, delay: 1.5 }}
              className="pointer-events-none absolute -left-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-fg text-dusk shadow-md ring-2 ring-dusk"
              aria-hidden
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z" />
                <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
              </svg>
            </motion.span>
          )}
        </AnimatePresence>
      </button>

      <AnimatePresence>
        {open && trick && (
          <motion.div
            key={key}
            role="dialog"
            aria-label="Остання взятка"
            // Opens downwards over my own hand (not up over the table, where it hid the right neighbour's score).
            className="sheet absolute right-0 top-full z-[60] mt-1.5 rounded-[20px] px-3 pb-2.5 pt-2 shadow-panel"
            style={{ transformOrigin: '85% 0%' }}
            initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.4, y: -16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.5, y: -14, transition: { duration: 0.18 } }}
            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
          >
            <div className="mb-1.5 whitespace-nowrap text-[12px] font-bold uppercase tracking-[0.12em] text-fg-muted">Остання взятка</div>
            <div className="flex items-start gap-1.5">
              {trick.map((t, i) => {
                const p = who(t.seat)
                const mine = t.seat === mySeat
                const label = t.card === '7S' && t.seven_mode ? sevenLabel(t.seven_mode, t.declared_suit) : null
                return (
                  <motion.div
                    key={`${t.seat}-${t.card}`}
                    className="flex flex-col items-center"
                    initial={reduce ? false : { opacity: 0, x: 24, rotate: 8 }}
                    animate={{ opacity: 1, x: 0, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 420, damping: 26, delay: 0.04 * i }}
                    style={{ width: cardW }}
                  >
                    <div className="relative rounded-[9%]" style={mine ? { boxShadow: '0 0 0 2px var(--color-accent), 0 0 14px 2px rgb(255 196 119 / .45)', borderRadius: cardW * 0.1 } : undefined}>
                      <PlayingCard card={t.card} w={cardW} shadow="sm" />
                    </div>
                    {label && (
                      <span className="mt-1 flex items-center gap-0.5 whitespace-nowrap rounded-full bg-accent px-1.5 text-[11px] font-extrabold leading-[15px] text-accent-fg">
                        {label.text}
                        {label.suit && <SuitIcon suit={label.suit} size={9} />}
                      </span>
                    )}
                    <span className="mt-1 flex max-w-full items-center gap-1" title={p.name}>
                      <Avatar id={p.id} name={p.name} size={16} bot={p.bot} />
                      {(mine || cardW >= 62) && (
                        <span className={`truncate text-[11px] font-semibold ${mine ? 'text-accent-hi' : 'text-fg-muted'}`}>{mine ? 'Ти' : p.name}</span>
                      )}
                    </span>
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
