import { AnimatePresence, motion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useGame } from '../../store/game'

export function ConnectionBanner() {
  const status = useGame((s) => s.status)
  const bad = status === 'reconnecting' || status === 'connecting'
  // Avoid flashing the banner for very short reconnects.
  const [show, setShow] = useState(false)
  useEffect(() => {
    if (!bad) {
      setShow(false)
      return
    }
    const t = setTimeout(() => setShow(true), 700)
    return () => clearTimeout(t)
  }, [bad])

  return (
    <AnimatePresence>
      {show && (
        <motion.div
          initial={{ y: -40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -40, opacity: 0 }}
          className="pointer-events-none fixed inset-x-0 top-0 z-[60] flex justify-center pt-[calc(env(safe-area-inset-top)+8px)]"
        >
          <div className="flex items-center gap-2.5 rounded-full border border-line/10 bg-surface/95 px-4 py-2 text-sm font-semibold text-fg shadow-[var(--shadow-panel)] backdrop-blur-xl">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
            </span>
            {status === 'connecting' ? 'Підключення…' : 'Зв’язок втрачено — перепідключаємось…'}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
