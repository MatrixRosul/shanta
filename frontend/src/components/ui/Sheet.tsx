import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef, type ReactNode } from 'react'
import { useViewport } from '../../lib/hooks'

interface Props {
  open: boolean
  onClose?: () => void
  title?: ReactNode
  children: ReactNode
  /** Wide dialog on large screens (scoreboard, rules). */
  wide?: boolean
  /** Narrow dialog on large screens (menu). */
  narrow?: boolean
  /** Do not dim / block the background. */
  modeless?: boolean
}

const DESKTOP = 1024
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select,textarea,[tabindex]:not([tabindex="-1"])'

/**
 * Bottom sheet on phones (drag down to close), centered dialog on ≥1024px (scale/fade, no handle).
 * Esc and backdrop click close it; Tab is trapped inside; focus returns to the opener on close.
 */
export function Sheet({ open, onClose, title, children, wide, narrow, modeless }: Props) {
  const vp = useViewport()
  const desktop = vp.w >= DESKTOP
  const reduce = useReducedMotion()
  const panel = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const t = requestAnimationFrame(() => {
      const box = panel.current
      if (box && !box.contains(document.activeElement)) box.focus({ preventScroll: true })
    })
    const on = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && closeRef.current) {
        e.stopPropagation()
        closeRef.current()
        return
      }
      if (e.key !== 'Tab' || modeless) return
      const box = panel.current
      if (!box) return
      const items = [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null)
      if (items.length === 0) {
        e.preventDefault()
        box.focus()
        return
      }
      const first = items[0]
      const last = items[items.length - 1]
      const cur = document.activeElement
      if (e.shiftKey && (cur === first || cur === box || !box.contains(cur))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (cur === last || !box.contains(cur))) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', on)
    return () => {
      cancelAnimationFrame(t)
      window.removeEventListener('keydown', on)
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true })
    }
  }, [open, modeless])

  const width = desktop ? (wide ? 'max-w-[900px]' : narrow ? 'max-w-[380px]' : 'max-w-[480px]') : wide ? 'sm:max-w-3xl' : 'sm:max-w-md'
  const motionProps = desktop
    ? {
        initial: { opacity: 0, scale: reduce ? 1 : 0.94, y: reduce ? 0 : 8 },
        animate: { opacity: 1, scale: 1, y: 0 },
        exit: { opacity: 0, scale: reduce ? 1 : 0.96, y: reduce ? 0 : 4 },
        transition: { type: 'spring' as const, stiffness: 520, damping: 34 },
      }
    : {
        initial: { y: '100%', opacity: 0.6 },
        animate: { y: 0, opacity: 1 },
        exit: { y: '100%', opacity: 0 },
        transition: { type: 'spring' as const, stiffness: 380, damping: 38 },
      }

  return (
    <AnimatePresence>
      {open && (
        <div
          className={`fixed inset-0 z-50 flex justify-center ${desktop ? 'items-center p-8' : 'items-end sm:items-center'} ${modeless ? 'pointer-events-none' : ''}`}
        >
          {!modeless && (
            <motion.div
              className={`absolute inset-0 ${desktop ? 'bg-night/55 backdrop-blur-[3px]' : 'bg-night/40 backdrop-blur-[2px]'}`}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
          )}
          <motion.div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-modal={!modeless}
            aria-label={typeof title === 'string' ? title : undefined}
            className={`sheet pointer-events-auto relative flex w-full flex-col overflow-hidden outline-none ${
              desktop ? `max-h-[min(86dvh,860px)] rounded-panel shadow-panel ${width}` : `max-h-[88dvh] rounded-t-panel pb-safe sm:mb-0 sm:rounded-panel ${width}`
            }`}
            {...motionProps}
            drag={onClose && !desktop ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (onClose && !desktop && (info.offset.y > 90 || info.velocity.y > 600)) onClose()
            }}
          >
            {!desktop && <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-haze/20 sm:hidden" />}
            {(title || onClose) && (
              <div className={`flex shrink-0 items-center justify-between gap-3 ${desktop ? 'px-6 pb-2 pt-5' : 'px-5 pb-2 pt-3'}`}>
                <div className="font-display text-xl font-extrabold text-fg">{title}</div>
                {onClose && (
                  <button
                    onClick={onClose}
                    aria-label="Закрити"
                    title={desktop ? 'Закрити (Esc)' : undefined}
                    className="grid h-10 w-10 cursor-pointer place-items-center rounded-full text-fg-muted transition hover:bg-haze/8 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                )}
              </div>
            )}
            <div
              className={`min-h-0 flex-1 overflow-y-auto overscroll-contain ${desktop ? 'px-6 pb-6' : 'px-5 pb-5'}`}
              onPointerDownCapture={desktop ? undefined : (e) => e.stopPropagation()}
            >
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
