// Ambient "твій хід" light: one soft amber glow rising from below my hand. Breathes in once when my turn starts, then holds a low steady glow; warms to orange and
// pulses gently once a second in the last 10 s of a timed turn (a bit stronger in the last 5 s). Never red.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import type { Urgency } from '../../lib/turnAttention'

const COLOR: Record<Urgency, string> = {
  calm: '255 196 119', // accent
  soon: '255 170 100', // warm orange
  now: '255 150 80',
}

export function TurnGlow({ active, urgency, turnId }: { active: boolean; urgency: Urgency; turnId: number }) {
  const reduce = useReducedMotion()
  const rgb = COLOR[urgency]
  const animate = reduce
    ? { opacity: urgency === 'calm' ? 0.7 : 0.9 }
    : urgency === 'calm'
      ? { opacity: [0, 1, 0.7], transition: { duration: 1.5, times: [0, 0.35, 1], ease: 'easeOut' as const } }
      : {
          opacity: urgency === 'now' ? [0.75, 1, 0.75] : [0.65, 0.92, 0.65],
          transition: { duration: 1, repeat: Infinity, ease: 'easeInOut' as const },
        }

  // ONE light for the whole game screen: a feathered radial gradient anchored below my hand.
  // It sits behind the table/strip/hand (no clipping by any container → no visible edges).
  return (
    <AnimatePresence>
      {active && (
        <motion.div
          key={turnId}
          className="pointer-events-none absolute inset-0 z-0"
          initial={{ opacity: 0 }}
          animate={animate}
          exit={{ opacity: 0, transition: { duration: 0.6 } }}
          style={{
            background: `radial-gradient(ellipse 85% 58% at 50% 112%, rgb(${rgb} / .26) 0%, rgb(${rgb} / .12) 38%, rgb(${rgb} / .04) 62%, transparent 80%)`,
            transition: 'background 500ms',
          }}
          aria-hidden
        />
      )}
    </AnimatePresence>
  )
}
