import { AnimatePresence, motion } from 'motion/react'
import { useGame } from '../../store/game'

export function Toasts() {
  const toasts = useGame((s) => s.toasts)
  const dismiss = useGame((s) => s.dismissToast)
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70] flex flex-col items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+64px)]">
      <AnimatePresence initial={false}>
        {toasts.map((t) => (
          <motion.button
            key={t.id}
            layout
            onClick={() => dismiss(t.id)}
            initial={{ opacity: 0, y: -16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.96 }}
            transition={{ type: 'spring', stiffness: 500, damping: 34 }}
            className={`pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-btn px-4 py-3 text-left text-sm font-semibold shadow-[var(--shadow-panel)] backdrop-blur-xl ${
              t.kind === 'error'
                ? 'border border-loss/30 bg-surface/95 text-fg'
                : t.kind === 'success'
                  ? 'border border-win/30 bg-surface/95 text-fg'
                  : 'border border-line/10 bg-surface/95 text-fg'
            }`}
          >
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${t.kind === 'error' ? 'bg-loss' : t.kind === 'success' ? 'bg-win' : 'bg-accent'}`}
            />
            {t.text}
          </motion.button>
        ))}
      </AnimatePresence>
    </div>
  )
}
