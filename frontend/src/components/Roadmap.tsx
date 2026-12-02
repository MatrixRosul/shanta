// Match roadmap: every deal of the match as ONE continuous sequence of chips, e.g. for 4 players
//   1 2 3 4 5 6 7 8 [9 9 9 9] 8 7 6 5 4 3 2 1 | Б Б Б Б | + + + + | − − − − | Т Т Т Т
// A tiny bar above each chip is proportional to the hand size, so Стандарт reads as a 1→X→1 "mountain";
// the repeated peak is grouped; mode changes get a thin divider + small mode icon (never for Стандарт).
//   preview — lobby (from config) · full — scoreboard / game detail · strip — game table (auto-scrolls)
//   compact — game table on short landscape phones (no bars, tiny chips).
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { HistoryEntry, ModeType } from '../protocol'
import type { DealSpec } from '../lib/schedule'
import { MODES, ModeIcon } from './modes'
import { plural, signed } from '../lib/format'
import { useElementSize, useViewport } from '../lib/hooks'

type Variant = 'strip' | 'stripLg' | 'compact' | 'full' | 'preview' | 'hero'

interface Props {
  schedule: DealSpec[]
  /** Index of the current deal; -1 = not started (lobby). */
  current?: number
  /** For done-deal markers. */
  history?: HistoryEntry[]
  mySeat?: number
  variant: Variant
  /** Match finished: everything is "done". */
  finished?: boolean
}

interface Chip {
  index: number
  spec: DealSpec
  key: string
}
type Unit =
  | { kind: 'divider'; mode: ModeType; first: boolean; key: string }
  | { kind: 'chip'; chip: Chip; key: string }
  | { kind: 'peak'; chips: Chip[]; key: string }

function buildUnits(schedule: DealSpec[]): Unit[] {
  const units: Unit[] = []
  const seen: Record<string, number> = {}
  const max = Math.max(1, ...schedule.map((s) => s.hand_size))
  let i = 0
  while (i < schedule.length) {
    const spec = schedule[i]
    const prev = schedule[i - 1]
    if (!prev || prev.mode !== spec.mode) {
      // Стандарт gets no icon; a leading Стандарт gets no divider at all.
      if (prev || spec.mode !== 'standard') units.push({ kind: 'divider', mode: spec.mode, first: !prev, key: `d:${spec.mode}` })
    }
    const mk = (k: number): Chip => {
      const s = schedule[k]
      const n = (seen[s.mode] = (seen[s.mode] ?? 0) + 1)
      return { index: k, spec: s, key: `${s.mode}:${n}` }
    }
    // Repeated peak in Стандарт → one group.
    if (spec.mode === 'standard' && spec.hand_size === max) {
      let j = i
      while (j < schedule.length && schedule[j].mode === 'standard' && schedule[j].hand_size === max) j++
      if (j - i > 1) {
        const chips = Array.from({ length: j - i }, (_, k) => mk(i + k))
        units.push({ kind: 'peak', chips, key: `peak:${chips[0].key}` })
        i = j
        continue
      }
    }
    const chip = mk(i)
    units.push({ kind: 'chip', chip, key: chip.key })
    i++
  }
  return units
}

const SIZES: Record<Variant, { w: number; h: number; bar: number; fs: number; gap: number }> = {
  preview: { w: 26, h: 26, bar: 16, fs: 12, gap: 3 },
  hero: { w: 32, h: 32, bar: 22, fs: 14, gap: 4 },
  full: { w: 26, h: 26, bar: 16, fs: 12, gap: 3 },
  strip: { w: 20, h: 20, bar: 8, fs: 11, gap: 2 },
  stripLg: { w: 29, h: 29, bar: 12, fs: 13, gap: 3 },
  compact: { w: 16, h: 16, bar: 0, fs: 9, gap: 2 },
}

export function Roadmap({ schedule, current = -1, history = [], mySeat, variant, finished }: Props) {
  const units = useMemo(() => buildUnits(schedule), [schedule])
  const maxHand = useMemo(() => Math.max(1, ...schedule.map((s) => s.hand_size)), [schedule])
  const myPts = useMemo(() => {
    const m = new Map<number, number>()
    if (mySeat == null) return m
    for (const h of history) {
      const r = h.results.find((x) => x.seat === mySeat)
      if (r) m.set(h.deal_index, r.points)
    }
    return m
  }, [history, mySeat])

  const reduce = useReducedMotion()
  const scrolls = variant === 'strip' || variant === 'stripLg' || variant === 'compact'
  const big = useViewport().w >= 1024
  const [fitRef, fitSize] = useElementSize<HTMLDivElement>()
  const base = variant === 'full' && big ? SIZES.hero : SIZES[variant]
  // Wrapping variants: shrink chips (down to 22px) so a short match fits on one line instead of wrapping a tail.
  const z = useMemo(() => {
    if (scrolls || !fitSize.width) return base
    const dividers = units.filter((u) => u.kind === 'divider').length
    const peaks = units.filter((u) => u.kind === 'peak').length
    const n = schedule.length
    const w = Math.floor((fitSize.width - (n - 1) * base.gap - dividers * 18 - peaks * 8) / n)
    if (w >= base.w || w < 22) return base
    const k = w / base.w
    return { ...base, w, h: w, bar: Math.round(base.bar * k), fs: Math.max(11, Math.round(base.fs * k)) }
  }, [base, scrolls, fitSize.width, units, schedule.length])
  const scroller = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<number | null>(null)

  // Keep the current deal centred in the strip.
  useEffect(() => {
    const box = scroller.current
    if (!box || current < 0) return
    const chip = box.querySelector<HTMLElement>(`[data-deal="${current}"]`)
    if (!chip) return
    const cr = chip.getBoundingClientRect()
    const br = box.getBoundingClientRect()
    const left = box.scrollLeft + cr.left - br.left - box.clientWidth / 2 + cr.width / 2
    box.scrollTo({ left, behavior: box.dataset.ready ? 'smooth' : 'auto' })
    box.dataset.ready = '1'
  }, [current, schedule.length, variant])

  useEffect(() => {
    if (picked == null || !scrolls) return
    const t = setTimeout(() => setPicked(null), 2200)
    return () => clearTimeout(t)
  }, [picked, scrolls])

  const detail = (i: number) => {
    const spec = schedule[i]
    if (!spec) return ''
    const pts = myPts.get(i)
    const base = `Роздача ${i + 1} · ${MODES[spec.mode].label} · ${spec.hand_size} ${plural(spec.hand_size, 'карта', 'карти', 'карт')}`
    return pts != null ? `${base} · ти ${signed(pts)}` : i === current && !finished ? `${base} · зараз` : base
  }

  const colH = z.bar ? z.bar + 3 + z.h : z.h
  const layout = reduce ? false : 'position'
  const spring = { type: 'spring', stiffness: 420, damping: 34 } as const

  const renderChip = ({ index, spec, key }: Chip) => {
    const def = MODES[spec.mode]
    const done = finished || (current >= 0 && index < current)
    // A finished match (game detail) keeps full colour; only an ongoing one dims the past.
    const dim = done && !finished
    const cur = !finished && index === current
    const pts = myPts.get(index)
    const label = spec.mode === 'standard' ? String(spec.hand_size) : def.letter
    const barH = Math.max(2, Math.round((z.bar * spec.hand_size) / maxHand))
    const showHere = cur && z.bar >= 10
    return (
      <motion.div
        key={key}
        layout={layout}
        initial={reduce ? false : { opacity: 0, scale: 0.6 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.6 }}
        transition={spring}
        className="flex shrink-0 flex-col items-center justify-end"
        style={{ width: z.w, height: colH }}
      >
        {z.bar > 0 &&
          (showHere ? (
            <span className="mb-[3px] text-[9px] font-extrabold uppercase leading-[10px] tracking-wide text-accent">тут</span>
          ) : (
            <span
              className="mb-[3px] rounded-full"
              style={{ width: z.w >= 32 ? 7 : z.w > 20 ? 6 : 4, height: barH, borderRadius: 3, background: def.tint, opacity: dim ? 0.25 : 0.6 }}
            />
          ))}
        <button
          data-deal={index}
          type="button"
          onClick={() => setPicked((p) => (p === index ? null : index))}
          title={detail(index)}
          aria-label={detail(index)}
          aria-current={cur ? 'step' : undefined}
          className="relative grid shrink-0 place-items-center rounded-[8px] font-display font-black tabular leading-none"
          style={{
            width: z.w,
            height: z.h,
            borderRadius: z.h <= 16 ? 5 : 8,
            fontSize: z.fs,
            color: cur ? 'var(--color-accent-fg)' : dim ? 'var(--color-fg-muted)' : def.tint,
            opacity: dim ? 0.5 : 1,
            background: cur ? 'var(--color-accent)' : dim ? 'rgb(255 255 255 / .05)' : `color-mix(in srgb, ${def.tint} 10%, transparent)`,
            boxShadow: cur
              ? '0 0 0 2px var(--color-accent-hi), 0 0 14px 2px color-mix(in srgb, var(--color-accent) 60%, transparent)'
              : dim
                ? undefined
                : `inset 0 0 0 1.5px color-mix(in srgb, ${def.tint} 38%, transparent)`,
          }}
        >
          <span className="relative">{label}</span>
          {done && z.h > 16 && (
            <span
              className="absolute -top-[4px] grid place-items-center rounded-full"
              style={{
                // Stay inside the gap so the badge never covers the neighbouring chip.
                right: -Math.max(1, z.gap - 1),
                width: z.h > 20 ? 11 : 9,
                height: z.h > 20 ? 11 : 9,
                background: pts == null ? 'var(--color-fg-muted)' : pts > 0 ? 'var(--color-win)' : pts < 0 ? 'var(--color-loss)' : 'var(--color-fg-muted)',
                boxShadow: '0 0 0 1.5px var(--color-night)',
              }}
            >
              <svg width="70%" height="70%" viewBox="0 0 10 10" fill="none" stroke="var(--color-night)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M2.2 5.3 4.2 7.2 7.8 3" />
              </svg>
            </span>
          )}
        </button>
      </motion.div>
    )
  }

  // Units glued into one no-wrap group. A divider never ends a line (glued to the next unit).
  // Wrapping variants also keep a short extra-mode group (Б Б Б / Т Т …) on one line, and never
  // leave a lone chip at the end of a group or of the whole roadmap.
  type Glue = { kind: 'glue'; items: Unit[]; key: string }
  const glued: (Unit | Glue)[] = []
  const glue = (items: Unit[]) => (items.length === 1 ? items[0] : ({ kind: 'glue', items, key: `g:${items[0].key}` } as Glue))
  for (let i = 0; i < units.length; i++) {
    const u = units[i]
    if (u.kind !== 'divider' || !units[i + 1]) {
      glued.push(u)
      continue
    }
    if (scrolls || u.mode === 'standard') {
      glued.push(glue([u, units[i + 1]]))
      i++
      continue
    }
    let j = i + 1
    while (j < units.length && units[j].kind !== 'divider') j++
    const body = units.slice(i + 1, j)
    if (body.length <= 8) glued.push(glue([u, ...body]))
    else {
      glued.push(glue([u, ...body.slice(0, 2)]))
      glued.push(...body.slice(2, -2))
      glued.push(glue(body.slice(-2)))
    }
    i = j - 1
  }
  // No widows: the last unit never sits alone on a new line.
  if (!scrolls && glued.length > 2) {
    const last = glued[glued.length - 1]
    const prev = glued[glued.length - 2]
    if (last.kind !== 'glue' && prev.kind !== 'glue') glued.splice(-2, 2, glue([prev, last]))
  }

  const body = (
    <LayoutGroup id={`roadmap-${variant}`}>
      <div
        className={`flex items-end ${scrolls ? 'w-max flex-nowrap px-[50%]' : 'flex-wrap gap-y-2'}`}
        style={{ columnGap: z.gap }}
      >
        <AnimatePresence initial={false} mode="popLayout">
          {glued.map((g) => {
            if (g.kind === 'glue')
              return (
                <motion.div key={g.key} layout={layout} transition={spring} className="flex shrink-0 items-end" style={{ columnGap: z.gap }}>
                  {g.items.map(renderUnit)}
                </motion.div>
              )
            return renderUnit(g)
          })}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  )

  function renderUnit(u: Unit) {
            if (u.kind === 'chip') return renderChip(u.chip)
            if (u.kind === 'peak')
              return (
                <motion.div
                  key={u.key}
                  layout={layout}
                  transition={spring}
                  exit={{ opacity: 0 }}
                  className="flex shrink-0 items-end rounded-[10px]"
                  style={{
                    columnGap: z.gap,
                    padding: z.h > 16 ? '0 2px 2px' : '0 1px 1px',
                    background: 'color-mix(in srgb, var(--color-accent) 11%, transparent)',
                  }}
                  title={`Пік: ${u.chips.length} ${plural(u.chips.length, 'роздача', 'роздачі', 'роздач')} по ${maxHand}`}
                >
                  <AnimatePresence initial={false} mode="popLayout">
                    {u.chips.map(renderChip)}
                  </AnimatePresence>
                </motion.div>
              )
            const def = MODES[u.mode]
            const icon = u.mode !== 'standard'
            return (
              <motion.div
                key={u.key}
                layout={layout}
                transition={spring}
                initial={reduce ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex shrink-0 flex-col items-center justify-end"
                style={{ height: colH, marginLeft: u.first ? 0 : z.gap + 1, marginRight: z.gap }}
                aria-hidden
              >
                {icon && (
                  <span className="grid place-items-center" style={{ color: def.tint, height: z.bar ? z.bar + 3 : z.h }}>
                    <ModeIcon mode={u.mode} size={z.w >= 32 ? 16 : z.bar ? 13 : 12} accent={false} />
                  </span>
                )}
                {(!icon || z.bar > 0) && !u.first && (
                  <span className="rounded-full" style={{ width: 1.5, height: z.h - 4, marginBottom: 2, background: 'rgb(255 255 255 / .16)' }} />
                )}
              </motion.div>
            )
  }

  if (scrolls)
    return (
      <div className="relative">
        <div
          ref={scroller}
          className={`no-scrollbar overflow-x-auto ${variant === 'compact' ? 'py-0.5' : 'py-1'}`}
          style={{
            maskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
            touchAction: 'pan-x',
          }}
        >
          {body}
        </div>
        {picked != null && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="sheet pointer-events-none absolute left-1/2 top-full z-50 mt-1 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 text-[11px] font-semibold text-fg shadow-panel"
          >
            {detail(picked)}
          </motion.div>
        )}
      </div>
    )

  return (
    <div ref={fitRef}>
      {body}
      {variant === 'full' && (
        <div className="mt-2.5 min-h-[18px] text-xs text-fg-muted">{picked != null ? detail(picked) : current >= 0 ? detail(current) : ''}</div>
      )}
      {(variant === 'preview' || variant === 'hero') && picked != null && <div className="mt-2 min-h-[18px] text-xs text-fg-muted">{detail(picked)}</div>}
    </div>
  )
}
