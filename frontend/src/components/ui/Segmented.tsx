import { motion } from 'motion/react'
import { useId } from 'react'

/** A pill radio group (lobby settings): the active option slides under a shared highlight. */
export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  editable,
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  editable: boolean
}) {
  const id = useId()
  return (
    <div className="flex rounded-2xl border border-line/10 bg-night/25 p-1" role="radiogroup">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={!editable}
            onClick={() => onChange(o.value)}
            className={`relative h-10 min-w-0 flex-1 whitespace-nowrap rounded-xl px-1.5 text-[13px] font-semibold tabular transition-colors lg:cursor-pointer lg:text-[14px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              active ? 'text-accent-fg' : 'text-fg-muted enabled:hover:text-fg'
            }`}
          >
            {active && <motion.span layoutId={id} className="absolute inset-0 rounded-xl bg-accent shadow" transition={{ type: 'spring', stiffness: 520, damping: 38 }} />}
            <span className="relative">{o.label}</span>
          </button>
        )
      })}
    </div>
  )
}
