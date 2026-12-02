import { avatarColor, initials } from '../../lib/format'
import { alpha, fade, tok } from '../../lib/theme'

interface Props {
  id: string
  name: string
  size?: number
  bot?: boolean
  dim?: boolean
}

export function Avatar({ id, name, size = 44, bot, dim }: Props) {
  const base = avatarColor(id)
  return (
    <div
      className="relative grid shrink-0 select-none place-items-center rounded-full font-extrabold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.36,
        letterSpacing: '0.02em',
        color: tok('ava-fg'),
        background: `radial-gradient(circle at 32% 25%, ${alpha('haze', 45)}, transparent 55%), ${base}`,
        boxShadow: `inset 0 -3px 8px ${alpha('shade', 12)}, 0 0 0 3px ${fade(base, 28)}, 0 8px 18px -8px ${alpha('shade', 50)}`,
        filter: dim ? 'grayscale(0.8) brightness(0.7)' : undefined,
        transition: 'filter 300ms',
      }}
    >
      {initials(name)}
      {bot && (
        <span
          className="absolute -bottom-0.5 -right-0.5 grid place-items-center rounded-full bg-surface text-accent ring-2 ring-dusk"
          style={{ width: size * 0.42, height: size * 0.42 }}
          title="Бот"
        >
          <svg viewBox="0 0 24 24" width={size * 0.26} height={size * 0.26} fill="currentColor" aria-hidden>
            <path d="M11 2h2v3h4a3 3 0 013 3v8a3 3 0 01-3 3H7a3 3 0 01-3-3V8a3 3 0 013-3h4V2zm-2 8.5a1.5 1.5 0 100 3 1.5 1.5 0 000-3zm6 0a1.5 1.5 0 100 3 1.5 1.5 0 000-3zM2 11h1v4H2v-4zm19 0h1v4h-1v-4z" />
          </svg>
        </span>
      )}
    </div>
  )
}
