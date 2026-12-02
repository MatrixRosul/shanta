import { useMemes } from '../../store/memes'

/**
 * A meme reaction: the (already rounded, cream-bordered) photo + a caption ribbon in the sticker style.
 * The image comes from the session cache (blob URL); until it loads only the caption is shown.
 */
export function MemeCard({
  id,
  size,
  fontSize = 13,
  placeholder,
  index = 0,
}: {
  id: string
  /** Image edge in px. */
  size: number
  fontSize?: number
  /** Picker: show a soft placeholder while the image loads (the table shows the caption alone). */
  placeholder?: boolean
  index?: number
}) {
  const meme = useMemes((s) => s.list.find((m) => m.id === id))
  const url = useMemes((s) => s.urls[id])
  if (!meme) return null
  const ribbon = index % 2 ? 'var(--color-ava-2)' : 'var(--color-accent)'
  return (
    <div className="flex flex-col items-center" style={{ width: Math.max(size, 84) }}>
      {url ? (
        <img
          src={url}
          alt=""
          draggable={false}
          width={size}
          height={size}
          className="block select-none"
          style={{ width: size, height: size, filter: 'drop-shadow(0 5px 10px rgb(10 10 40 / .45))' }}
        />
      ) : placeholder ? (
        <div className="animate-pulse motion-reduce:animate-none rounded-[18%] bg-haze/10" style={{ width: size * 0.92, height: size * 0.92, margin: size * 0.04 }} />
      ) : null}
      <div
        className="relative z-10 max-w-full rounded-[12px] px-2 py-[3px] text-center font-display font-black leading-[1.15]"
        style={{
          marginTop: url || placeholder ? -Math.round(size * 0.13) : 0,
          fontSize,
          color: 'var(--color-ava-fg)',
          background: ribbon,
          border: '2.5px solid var(--color-ava-fg)',
          boxShadow: '0 0 0 3px var(--color-card), 0 6px 12px -4px rgb(10 10 40 / .5)',
          transform: 'rotate(-2deg)',
          display: '-webkit-box',
          WebkitLineClamp: 2,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          overflowWrap: 'anywhere',
        }}
        title={meme.caption}
      >
        {meme.caption}
      </div>
    </div>
  )
}

/** Picker thumbnail: just the framed image (the caption is rendered as small text by the picker). */
export function MemeThumb({ id, size }: { id: string; size: number }) {
  const url = useMemes((s) => s.urls[id])
  return url ? (
    <img
      src={url}
      alt=""
      draggable={false}
      width={size}
      height={size}
      className="block select-none transition-transform duration-150 group-hover:-rotate-2"
      style={{ width: size, height: size, filter: 'drop-shadow(0 3px 6px rgb(10 10 40 / .4))' }}
    />
  ) : (
    <div className="animate-pulse motion-reduce:animate-none rounded-[18%] bg-haze/10" style={{ width: size * 0.92, height: size * 0.92, margin: size * 0.04 }} />
  )
}
