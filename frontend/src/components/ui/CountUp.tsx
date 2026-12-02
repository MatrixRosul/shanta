import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { useEffect } from 'react'
import { fmtScore, signed } from '../../lib/format'

/** Animated number that counts from `from` to `value`. */
export function CountUp({
  value,
  from = 0,
  delay = 0,
  duration = 0.9,
  sign,
  className,
}: {
  value: number
  from?: number
  delay?: number
  duration?: number
  sign?: boolean
  className?: string
}) {
  const mv = useMotionValue(from)
  const text = useTransform(mv, (v) => (sign ? signed(Math.round(v)) : fmtScore(Math.round(v))))
  useEffect(() => {
    const c = animate(mv, value, { duration, delay, ease: [0.16, 1, 0.3, 1] })
    return () => c.stop()
  }, [value, delay, duration, mv])
  return <motion.span className={className}>{text}</motion.span>
}
