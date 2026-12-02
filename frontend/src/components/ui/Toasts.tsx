import { AnimatePresence, motion } from 'motion/react'
import { useGame } from '../../store/game'

export function Toasts() {
  const toasts = useGame((s) => s.toasts)
  const dismiss = useGame((s) => s.dismissToast)
  return (
    // Always-mounted polite region; errors announce assertively via role="alert".
    <div
      aria-live="polite"
      aria-relevant="additions"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+64px)]"
    >
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.div
            key={t.id}
            layout
            role={t.kind === 'error' ? 'alert' : 'status'}
            aria-atomic="true"
            onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className={`pointer-events-auto flex max-w-sm cursor-pointer items-center gap-2.5 rounded-btn py-3 pr-2 pl-4 text-left text-sm font-semibold shadow-[var(--shadow-panel)] backdrop-blur-xl ${
              t.kind === 'error'
                ? 'border border-loss/30 bg-surface/95 text-fg'
                : t.kind === 'success'
                  ? 'border border-win/30 bg-surface/95 text-fg'
                  : 'border border-line/10 bg-surface/95 text-fg'
            }`}
          >
            <span
              aria-hidden
              className={`h-2 w-2 shrink-0 rounded-full ${t.kind === 'error' ? 'bg-loss' : t.kind === 'success' ? 'bg-win' : 'bg-accent'}`}
            />
            <span className="min-w-0 flex-1">{t.text}</span>
            <button
              type="button"
              aria-label="Закрити сповіщення"
              onClick={(e) => {
                e.stopPropagation()
                dismiss(t.id)
              }}
              className="-my-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-fg-muted transition-colors hover:bg-chip hover:text-fg"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden>
                <path d="M1.5 1.5l7 7M8.5 1.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}
