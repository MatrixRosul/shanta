import { AnimatePresence, motion } from 'motion/react'
import { useEffect, type ReactNode } from 'react'

interface Props {
  open: boolean
  onClose?: () => void
  title?: ReactNode
  children: ReactNode
  /** Max width on large screens. */
  wide?: boolean
  /** Do not dim / block the background. */
  modeless?: boolean
}

/** Bottom sheet on phones, centered dialog on wide screens. */
export function Sheet({ open, onClose, title, children, wide, modeless }: Props) {
  useEffect(() => {
    if (!open || !onClose) return
    const on = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <div className={`fixed inset-0 z-50 flex items-end justify-center sm:items-center ${modeless ? 'pointer-events-none' : ''}`}>
          {!modeless && (
            <motion.div
              className="absolute inset-0 bg-night/40 backdrop-blur-[2px]"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
            />
          )}
          <motion.div
            role="dialog"
            aria-modal={!modeless}
            className={`sheet pointer-events-auto relative flex max-h-[88dvh] w-full flex-col overflow-hidden rounded-t-panel pb-safe sm:rounded-panel ${wide ? 'sm:max-w-3xl' : 'sm:max-w-md'} sm:mb-0`}
            initial={{ y: '100%', opacity: 0.6 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: '100%', opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 38 }}
            drag={onClose ? 'y' : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.5 }}
            onDragEnd={(_, info) => {
              if (onClose && (info.offset.y > 90 || info.velocity.y > 600)) onClose()
            }}
          >
            <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-haze/20 sm:hidden" />
            {(title || onClose) && (
              <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-2 pt-3">
                <div className="font-display text-xl font-extrabold text-fg">{title}</div>
                {onClose && (
                  <button
                    onClick={onClose}
                    aria-label="Закрити"
                    className="grid h-10 w-10 place-items-center rounded-full text-fg-muted hover:bg-haze/5 hover:text-fg"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                      <path d="M6 6l12 12M18 6L6 18" />
                    </svg>
                  </button>
                )}
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5" onPointerDownCapture={(e) => e.stopPropagation()}>
              {children}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  )
}
