import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect } from 'react'

interface Props {
  size: number
  active: boolean
  deadline: number | null
  totalSeconds: number
}

/** Glowing ring around an avatar; drains smoothly until the turn deadline. */
export function TurnRing({ size, active, deadline, totalSeconds }: Props) {
  const pad = 5
  const d = size + pad * 2
  const r = d / 2 - 2
  const c = 2 * Math.PI * r
  const progress = useMotionValue(1)
  const offset = useTransform(progress, (p) => c * (1 - p))
  const stroke = useTransform(progress, (p) =>
    p > 0.33 ? 'var(--color-accent)' : p > 0.15 ? 'var(--color-warn)' : 'var(--color-loss)',
  )

  useEffect(() => {
    if (!active || !deadline || totalSeconds <= 0) {
      progress.set(1)
      return
    }
    const total = totalSeconds * 1000
    const remaining = Math.max(0, deadline - Date.now())
    progress.set(Math.min(1, remaining / total))
    const ctl = animate(progress, 0, { duration: remaining / 1000, ease: 'linear' })
    return () => ctl.stop()
  }, [active, deadline, totalSeconds, progress])

  if (!active) return null
  const timed = !!deadline && totalSeconds > 0
  return (
    <motion.svg
      width={d}
      height={d}
      className="pointer-events-none absolute"
      style={{ left: -pad, top: -pad, rotate: -90 }}
      initial={{ opacity: 0, scale: 0.85 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ type: 'spring', stiffness: 400, damping: 26 }}
      aria-hidden
    >
      <defs>
        <filter id="ringGlow" x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="2.2" result="b" />
          <feMerge>
            <feMergeNode in="b" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <circle cx={d / 2} cy={d / 2} r={r} fill="none" stroke="var(--color-chip)" strokeWidth={3} />
      {timed ? (
        <motion.circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill="none"
          strokeWidth={3}
          strokeLinecap="round"
          strokeDasharray={c}
          style={{ strokeDashoffset: offset, stroke }}
          filter="url(#ringGlow)"
        />
      ) : (
        <motion.circle
          cx={d / 2}
          cy={d / 2}
          r={r}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth={3}
          filter="url(#ringGlow)"
          animate={{ opacity: [0.45, 1, 0.45] }}
          transition={{ repeat: Infinity, duration: 1.6, ease: 'easeInOut' }}
        />
      )}
    </motion.svg>
  )
}
