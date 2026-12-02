import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useGame } from '../../store/game'
import { useViewport } from '../../lib/hooks'
import { haptic } from '../../lib/format'
import { Sticker, STICKERS, STICKER_BY_ID } from '../stickers'
import { MemeCard, MemeThumb } from '../stickers/Meme'
import { isMeme, memeId, useMemes } from '../../store/memes'
import type { Point } from './geometry'

const LIFE = 2.6 // seconds a received sticker stays on screen
const MEME_LIFE = 3.2 // memes have a caption to read
const TAB_KEY = 'shanta:picker-tab'
const COOLDOWN = 900 // ms (server drops anything faster than 0.8 s)

/** Received stickers: pop near the sender's seat, idle-wiggle, then float up and fade. */
export function ReactionLayer({
  posOf,
  center,
  compact,
}: {
  posOf: (playerId: string) => Point | null
  /** Table centre: stickers pop on the table side of the seat so they never cover the avatar or name. */
  center: Point
  compact: boolean
}) {
  const reactions = useGame((s) => s.reactions)
  const drop = useGame((s) => s.dropReaction)
  const reduce = useReducedMotion()
  const ref = useRef<HTMLDivElement>(null)
  const size = compact ? 84 : 104
  const memeSize = compact ? 100 : 120
  const memes = useMemes((s) => s.list)
  const W = ref.current?.clientWidth ?? 0
  const H = ref.current?.clientHeight ?? 0

  // Stack several stickers from the same player: each newer one is offset so they don't cover each other.
  const slot = new Map<number, number>()
  const perPlayer = new Map<string, number>()
  for (const r of reactions) {
    const k = perPlayer.get(r.playerId) ?? 0
    slot.set(r.id, k)
    perPlayer.set(r.playerId, k + 1)
  }

  return (
    <div ref={ref} className="pointer-events-none absolute inset-0 z-50 overflow-visible">
      <AnimatePresence>
        {reactions.map((r) => {
          const p = posOf(r.playerId)
          if (!p) return null
          if (isMeme(r.sticker)) {
            const id = memeId(r.sticker)
            if (!memes.some((m) => m.id === id)) return null // unknown / not loaded list → ignore
            return <MemePop key={r.id} r={r} p={p} center={center} W={W} H={H} size={memeSize} k={slot.get(r.id) ?? 0} memeId={id} onDone={() => drop(r.id)} compact={compact} />
          }
          const def = STICKER_BY_ID[r.sticker]
          if (!def) return null
          const k = slot.get(r.id) ?? 0
          const ox = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * size * 0.42
          const oy = -k * size * 0.12
          const dx = center.x - p.x
          const dy = center.y - p.y
          const len = Math.hypot(dx, dy) || 1
          const away = size * 0.62 + 18
          let x = p.x + (dx / len) * away + ox
          let y = p.y + (dy / len) * away + oy
          if (W > 0) x = Math.max(size / 2 + 4, Math.min(W - size / 2 - 4, x))
          if (H > 0) y = Math.max(size / 2 + 4, Math.min(H + size * 0.2, y))
          const tilt = ((r.id * 37) % 14) - 7
          return (
            <motion.div
              key={r.id}
              className="absolute"
              style={{ left: x - size / 2, top: y - size / 2, width: size, height: size, zIndex: r.id }}
              initial={{ scale: 0.2, opacity: 0, y: 14, rotate: tilt - 20 }}
              animate={{
                scale: [0.2, 1.18, 0.94, 1.02, 1, 1, 0.86],
                opacity: [0, 1, 1, 1, 1, 1, 0],
                y: [14, -4, 0, 0, 0, 0, -56],
                rotate: [tilt - 20, tilt + 6, tilt - 2, tilt, tilt, tilt, tilt],
              }}
              transition={{ duration: LIFE, times: [0, 0.1, 0.17, 0.22, 0.26, 0.74, 1], ease: 'easeOut' }}
              onAnimationComplete={() => drop(r.id)}
            >
              <motion.div
                className="h-full w-full"
                style={{ transformOrigin: '50% 80%' }}
                initial={false}
                animate={reduce ? undefined : def.idle.animate}
                transition={{ ...def.idle.transition, delay: 0.45 }}
              >
                <Sticker id={r.sticker} size={size} />
              </motion.div>
            </motion.div>
          )
        })}
      </AnimatePresence>
    </div>
  )
}

function MemePop({
  r,
  p,
  center,
  W,
  H,
  size,
  k,
  memeId: id,
  onDone,
  compact,
}: {
  r: { id: number }
  p: Point
  center: Point
  W: number
  H: number
  size: number
  k: number
  memeId: string
  onDone: () => void
  compact: boolean
}) {
  const boxH = size + 30 // image + caption ribbon
  const ox = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2) * size * 0.45
  const dx = center.x - p.x
  const dy = center.y - p.y
  const len = Math.hypot(dx, dy) || 1
  const away = size * 0.62 + 22
  let x = p.x + (dx / len) * away + ox
  let y = p.y + (dy / len) * away - k * size * 0.1
  if (W > 0) x = Math.max(size / 2 + 6, Math.min(W - size / 2 - 6, x))
  if (H > 0) y = Math.max(boxH / 2 + 4, Math.min(H - boxH / 2 + size * 0.25, y))
  const tilt = ((r.id * 41) % 10) - 5
  return (
    <motion.div
      className="absolute"
      style={{ left: x - size / 2, top: y - boxH / 2, width: size, zIndex: 1000 + r.id }}
      initial={{ scale: 0.3, opacity: 0, y: 18, rotate: tilt - 14 }}
      animate={{
        scale: [0.3, 1.12, 0.95, 1.02, 1, 1, 0.9],
        opacity: [0, 1, 1, 1, 1, 1, 0],
        y: [18, -6, 2, 0, 0, -6, -60],
        rotate: [tilt - 14, tilt + 5, tilt - 2, tilt, tilt, tilt, tilt + 2],
      }}
      transition={{ duration: MEME_LIFE, times: [0, 0.08, 0.14, 0.19, 0.23, 0.8, 1], ease: 'easeOut' }}
      onAnimationComplete={onDone}
    >
      <MemeCard id={id} size={size} fontSize={compact ? 12 : 13.5} />
    </motion.div>
  )
}

/** Reaction button + sticker picker (bottom sheet on phones, popover on desktop). */
export function ReactionBar({ onReact, yieldTo = false }: { onReact: (sticker: string) => void; /** My turn just started: get out of the way of the hand. */ yieldTo?: boolean }) {
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (yieldTo) setOpen(false)
  }, [yieldTo])
  const [coolUntil, setCoolUntil] = useState(0)
  const cool = coolUntil > 0
  const btn = useRef<HTMLButtonElement>(null)
  const vp = useViewport()
  const phone = vp.w < 640
  // On my turn a bottom sheet would cover the hand / bid dock → use the popover above the button instead.
  const sheet = phone && !yieldTo
  const pop = useRef<HTMLDivElement>(null)
  const [anchor, setAnchor] = useState<{ right: number; bottom: number } | null>(null)
  const memes = useMemes((s) => s.list)
  const memeStatus = useMemes((s) => s.status)
  // Memes are the main reactions: a fresh session always opens on them; an explicit switch to Стікери is
  // remembered for this session only.
  const [picked, setPicked] = useState<'stickers' | 'memes'>(() => (sessionStorage.getItem(TAB_KEY) === 'stickers' ? 'stickers' : 'memes'))
  const memesUnavailable = memeStatus === 'error' || (memeStatus === 'ready' && memes.length === 0)
  const tab = picked === 'memes' && memesUnavailable ? 'stickers' : picked
  const setTab = (t: 'stickers' | 'memes') => {
    setPicked(t)
    try {
      sessionStorage.setItem(TAB_KEY, t)
    } catch {
      /* ignore */
    }
  }
  useEffect(() => {
    if (open) void useMemes.getState().load() // retry if the first load failed
  }, [open])

  useEffect(() => {
    if (!coolUntil) return
    const t = setTimeout(() => setCoolUntil(0), Math.max(0, coolUntil - Date.now()))
    return () => clearTimeout(t)
  }, [coolUntil])

  useLayoutEffect(() => {
    if (!open || !btn.current) return
    const r = btn.current.getBoundingClientRect()
    setAnchor({ right: Math.max(12, vp.w - r.right), bottom: Math.max(12, vp.h - r.top + 10) })
  }, [open, vp.w, vp.h])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    // Popover: no blocking backdrop — a tap elsewhere (e.g. on a card in my hand) closes it AND still does its job.
    const onDown = (e: PointerEvent) => {
      if (sheet || !(e.target instanceof Node)) return
      if (pop.current?.contains(e.target) || btn.current?.contains(e.target)) return
      setOpen(false)
    }
    window.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('pointerdown', onDown, true)
    }
  }, [open, sheet])

  const pick = (id: string) => {
    if (cool) return
    onReact(id)
    haptic()
    setCoolUntil(Date.now() + COOLDOWN)
    setOpen(false)
  }

  // Compact picker: 4 memes / 5 stickers per row, so the whole set fits in ~2 rows without scrolling.
  // Desktop (≥1024) popover is a bit larger: memes ~96px with 12px captions, stickers ~64px.
  const big = vp.w >= 1024
  const memeCell = phone ? Math.min(76, Math.floor((vp.w - 40 - 3 * 6) / 4) - 4) : big ? 96 : 72
  const cell = phone ? Math.min(52, Math.floor((vp.w - 40 - 4 * 4) / 5) - 6) : big ? 64 : 50
  const stickerGrid = (
    <div className="grid grid-cols-5 gap-1">
      {STICKERS.map((s, i) => (
        <motion.button
          key={s.id}
          initial={{ opacity: 0, scale: 0.6, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 520, damping: 26, delay: 0.015 * i }}
          whileHover={{ scale: 1.08, rotate: -3 }}
          whileTap={{ scale: 0.88 }}
          onClick={() => pick(s.id)}
          aria-label={s.caption}
          title={s.caption}
          className="grid place-items-center rounded-xl p-0.5 transition-colors hover:bg-haze/8 focus-visible:bg-haze/10 focus-visible:outline-none"
          style={{ width: cell + 6, height: cell + 6 }}
        >
          <Sticker id={s.id} size={cell} />
        </motion.button>
      ))}
    </div>
  )
  const memeGrid =
    memes.length === 0 ? (
      <div className="grid place-items-center px-6 py-8 text-center text-sm text-fg-muted" style={{ width: sheet ? undefined : 4 * (memeCell + 10) }}>
        {memeStatus === 'loading' || memeStatus === 'idle' ? 'Завантажуємо меми…' : memeStatus === 'error' ? 'Не вдалося завантажити меми' : 'Мемів поки немає'}
      </div>
    ) : (
      <div className="grid grid-cols-4 gap-x-1.5 gap-y-2">
        {memes.map((m, i) => (
          <motion.button
            key={m.id}
            initial={{ opacity: 0, scale: 0.7, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ type: 'spring', stiffness: 480, damping: 26, delay: 0.02 * i }}
            whileHover={{ scale: 1.05, rotate: -2 }}
            whileTap={{ scale: 0.9 }}
            onClick={() => pick(`meme:${m.id}`)}
            aria-label={m.caption}
            title={m.caption}
            className="group flex flex-col items-center gap-1 rounded-xl p-0.5 transition-colors hover:bg-haze/8 focus-visible:bg-haze/10 focus-visible:outline-none"
            style={{ width: memeCell + 4 }}
          >
            <MemeThumb id={m.id} size={memeCell} />
            <span className={`line-clamp-2 w-full text-center font-semibold leading-[1.15] text-fg/80 group-hover:text-fg ${big ? 'text-[12px]' : 'text-[11px]'}`}>
              {m.caption}
            </span>
          </motion.button>
        ))}
      </div>
    )
  const tabs = (
    <div role="tablist" className="relative inline-grid grid-cols-2 rounded-full bg-night/30 p-0.5">
      {(
        [
          ['memes', 'Меми'],
          ['stickers', 'Стікери'],
        ] as const
      ).map(([k, label]) => (
        <button
          key={k}
          type="button"
          role="tab"
          aria-selected={tab === k}
          disabled={k === 'memes' && memesUnavailable}
          onClick={() => setTab(k)}
          className={`relative h-7 rounded-full px-3.5 text-[13px] font-bold transition-colors disabled:opacity-40 ${tab === k ? 'text-accent-fg' : 'text-fg-muted hover:text-fg'}`}
        >
          {tab === k && (
            <motion.span
              layoutId="picker-tab"
              className="absolute inset-0 rounded-full bg-accent"
              transition={{ type: 'spring', stiffness: 500, damping: 36 }}
            />
          )}
          <span className="relative">{label}</span>
        </button>
      ))}
    </div>
  )
  // Same box for both tabs: switching Меми ↔ Стікери must not make the sheet jump.
  const gridH = sheet ? 'min(36dvh, 280px)' : Math.round(Math.min(big ? 380 : phone ? 240 : 300, vp.h * (phone ? 0.36 : 0.52)))
  const gridW = sheet ? undefined : 4 * (memeCell + 4) + 3 * 6
  const grid = (
    <div className="no-scrollbar overflow-y-auto overscroll-contain" style={{ height: gridH, width: gridW }}>
      <div className="flex justify-center">{tab === 'stickers' ? stickerGrid : memeGrid}</div>
    </div>
  )
  const closeBtn = (
    <button
      type="button"
      onClick={() => setOpen(false)}
      aria-label="Закрити"
      className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-haze/8 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </button>
  )
  const header = (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      <span className="w-10 shrink-0" aria-hidden />
      {tabs}
      {closeBtn}
    </div>
  )

  return (
    <>
      <button
        ref={btn}
        onClick={() => setOpen((o) => !o)}
        aria-label="Стікери"
        aria-expanded={open}
        className={`relative grid h-11 w-11 shrink-0 place-items-center rounded-full border transition ${
          open ? 'border-accent/50 bg-accent/15' : 'border-line/15 bg-chip hover:bg-haze/5'
        }`}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="var(--color-accent)" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: cool ? 0.45 : 1 }} aria-hidden>
          {/* a little sticker with a peeled corner */}
          <path d="M20 13.5V7a3 3 0 0 0-3-3H7a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h6.5z" />
          <path d="M13.5 20c0-3.6 2.9-6.5 6.5-6.5" />
          <circle cx="9.3" cy="10" r="0.9" fill="var(--color-accent)" stroke="none" />
          <circle cx="14.7" cy="10" r="0.9" fill="var(--color-accent)" stroke="none" />
          <path d="M9.5 14.2s1 1.1 2.5 1.1" />
        </svg>
        {cool && (
          <svg className="pointer-events-none absolute inset-0 -rotate-90" viewBox="0 0 44 44">
            <motion.circle
              cx="22"
              cy="22"
              r="20.5"
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2"
              strokeLinecap="round"
              initial={{ pathLength: 1 }}
              animate={{ pathLength: 0 }}
              transition={{ duration: COOLDOWN / 1000, ease: 'linear' }}
            />
          </svg>
        )}
      </button>
      {createPortal(
        <AnimatePresence>
          {open && sheet && (
            <motion.div key="bg" className="fixed inset-0 z-[90]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} style={{ background: 'rgb(10 10 40 / .45)' }} />
          )}
          {open && sheet && (
            <motion.div
              key="sheet"
              role="dialog"
              aria-label="Стікери"
              className="sheet fixed inset-x-0 bottom-0 z-[91] rounded-t-panel px-3 pt-2 shadow-panel"
              style={{ paddingBottom: 'max(env(safe-area-inset-bottom), 14px)', paddingLeft: 'max(env(safe-area-inset-left), 12px)', paddingRight: 'max(env(safe-area-inset-right), 12px)' }}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 36 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, i) => (i.offset.y > 60 || i.velocity.y > 400) && setOpen(false)}
            >
              <div className="mx-auto mb-1 h-1 w-9 rounded-full bg-haze/20" />
              {header}
              {grid}
            </motion.div>
          )}
          {open && !sheet && anchor && (
            <motion.div
              key="pop"
              ref={pop}
              role="dialog"
              aria-label="Стікери"
              className="sheet fixed z-[91] w-max rounded-[20px] p-2 shadow-panel"
              style={
                phone
                  ? // Phone, my turn: hang from the top so the hand and the bid dock stay free.
                    { top: 'calc(env(safe-area-inset-top) + 100px)', left: '50%', x: '-50%', transformOrigin: '50% 0%', maxWidth: 'calc(100vw - 24px)' }
                  : { right: anchor.right, bottom: anchor.bottom, transformOrigin: '90% 100%', maxWidth: 'calc(100vw - 24px)' }
              }
              initial={{ opacity: 0, y: 12, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.9 }}
              transition={{ type: 'spring', stiffness: 480, damping: 30 }}
            >
              {header}
              {grid}
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  )
}
