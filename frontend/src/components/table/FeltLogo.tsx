import { SuitIcon } from '../cards/SuitIcon'

/**
 * «Шанта» printed into the felt, like the logo on a real card table: centred under the trick,
 * low-contrast (embossed), never interactive. Cards on the table simply cover it during play.
 */
export function FeltLogo({ x, y, width }: { x: number; y: number; width: number }) {
  const fs = Math.max(22, Math.min(52, width * 0.085))
  const ink = 'rgb(255 236 205 / 0.075)'
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute flex select-none flex-col items-center"
      style={{ left: x, top: y, transform: 'translate(-50%, -50%)', zIndex: 1 }}
    >
      <div className="flex items-center" style={{ gap: fs * 0.18, marginBottom: fs * 0.12 }}>
        {(['H', 'S', 'D', 'C'] as const).map((s) => (
          <SuitIcon key={s} suit={s} size={fs * 0.24} onDark color={ink} />
        ))}
      </div>
      <div className="flex items-center" style={{ gap: fs * 0.3 }}>
        <span style={{ width: fs * 0.9, height: 1.5, background: `linear-gradient(90deg, transparent, ${ink})` }} />
        <span
          className="font-display font-black leading-none"
          style={{
            fontSize: fs,
            letterSpacing: '0.06em',
            color: ink,
            // engraved: a dark lip above, a faint light edge below
            textShadow: '0 -1px 0 rgb(0 0 0 / 0.22), 0 1px 0 rgb(255 255 255 / 0.04)',
          }}
        >
          Шанта
        </span>
        <span style={{ width: fs * 0.9, height: 1.5, background: `linear-gradient(270deg, transparent, ${ink})` }} />
      </div>
    </div>
  )
}
