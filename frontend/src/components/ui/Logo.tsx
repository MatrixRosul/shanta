import { SuitIcon } from '../cards/SuitIcon'
import { alpha } from '../../lib/theme'
import { PLATFORM_NAME } from '../../lib/brand'

/** Wordmark with the four suits above it. Defaults to the platform name; a game passes its own title. */
export function Logo({ size = 56, heading = true, title = PLATFORM_NAME }: { size?: number; heading?: boolean; title?: string }) {
  const Tag = heading ? 'h1' : 'div'
  return (
    <div className="flex flex-col items-center">
      <div className="mb-2 flex items-center gap-2 opacity-90">
        {(['H', 'S', 'D', 'C'] as const).map((s) => (
          <SuitIcon key={s} suit={s} size={size * 0.22} onDark color={s === 'H' || s === 'D' ? 'var(--color-suit-red-soft)' : 'var(--color-accent)'} />
        ))}
      </div>
      <Tag
        className="font-display font-black leading-none text-accent"
        style={{ fontSize: size, letterSpacing: '0.03em', textShadow: `0 6px 30px ${alpha('accent', 25)}` }}
      >
        {title}
      </Tag>
    </div>
  )
}
