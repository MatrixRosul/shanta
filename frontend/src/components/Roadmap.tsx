// Match roadmap: every deal of the match as a chip, grouped by mode.
// strip — compact, auto-scrolls to keep the current deal centred (game table);
// full — scoreboard sheet (wraps, with group labels and my result per deal);
// preview — lobby (from config, no state).
import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { HistoryEntry } from '../protocol'
import type { DealSpec } from '../lib/schedule'
import { MODES, ModeIcon } from './modes'
import { plural, signed } from '../lib/format'

type Variant = 'strip' | 'full' | 'preview'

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

interface Group {
  mode: DealSpec['mode']
  items: { spec: DealSpec; index: number }[]
}

function groupRuns(schedule: DealSpec[]): Group[] {
  const out: Group[] = []
  schedule.forEach((spec, index) => {
    const last = out[out.length - 1]
    if (last && last.mode === spec.mode) last.items.push({ spec, index })
    else out.push({ mode: spec.mode, items: [{ spec, index }] })
  })
  return out
}

export function Roadmap({ schedule, current = -1, history = [], mySeat, variant, finished }: Props) {
  const groups = useMemo(() => groupRuns(schedule), [schedule])
  const myPts = useMemo(() => {
    const m = new Map<number, number>()
    if (mySeat == null) return m
    for (const h of history) {
      const r = h.results.find((x) => x.seat === mySeat)
      if (r) m.set(h.deal_index, r.points)
    }
    return m
  }, [history, mySeat])

  const strip = variant === 'strip'
  const scroller = useRef<HTMLDivElement>(null)
  const [picked, setPicked] = useState<number | null>(null)

  // Keep the current deal centred in the strip.
  useEffect(() => {
    const box = scroller.current
    if (!box || current < 0) return
    const chip = box.querySelector<HTMLElement>(`[data-deal="${current}"]`)
    if (!chip) return
    const left = chip.offsetLeft - box.clientWidth / 2 + chip.offsetWidth / 2
    box.scrollTo({ left, behavior: box.dataset.ready ? 'smooth' : 'auto' })
    box.dataset.ready = '1'
  }, [current, schedule.length])

  useEffect(() => {
    if (picked == null || !strip) return
    const t = setTimeout(() => setPicked(null), 2200)
    return () => clearTimeout(t)
  }, [picked, strip])

  const chipW = strip ? 20 : 26
  const chipH = strip ? 22 : 28
  const fs = strip ? 11 : 13

  const detail = (i: number) => {
    const spec = schedule[i]
    if (!spec) return ''
    const pts = myPts.get(i)
    const base = `Роздача ${i + 1} · ${MODES[spec.mode].label} · ${spec.hand_size} ${plural(spec.hand_size, 'карта', 'карти', 'карт')}`
    return pts != null ? `${base} · ти ${signed(pts)}` : i === current ? `${base} · зараз` : base
  }

  const body = (
    <div className={`flex ${strip ? 'w-max items-center gap-2 px-[50%]' : 'flex-wrap items-end gap-x-2.5 gap-y-3'}`}>
      {groups.map((g, gi) => {
        const def = MODES[g.mode]
        return (
          <div key={gi} className={`flex flex-col gap-1 ${strip ? '' : 'max-w-full'}`}>
            {!strip && (
              <div className="flex items-center gap-1 pl-0.5 text-[11px] font-bold" style={{ color: def.tint }}>
                <ModeIcon mode={g.mode} size={14} />
                <span>{def.label}</span>
              </div>
            )}
            <div
              className={`flex items-center gap-[3px] rounded-[12px] p-[3px] ${strip ? '' : 'flex-wrap gap-y-[18px] self-start'}`}
              style={{ background: `color-mix(in srgb, ${def.tint} 9%, transparent)` }}
            >
              {strip && (
                <span className="grid place-items-center px-0.5" style={{ color: def.tint }}>
                  <ModeIcon mode={g.mode} size={13} accent={false} />
                </span>
              )}
              {g.items.map(({ spec, index }) => {
                const done = finished || (current >= 0 && index < current)
                const cur = !finished && index === current
                const pts = myPts.get(index)
                const label = spec.mode === 'standard' ? String(spec.hand_size) : def.letter
                return (
                  <button
                    key={index}
                    data-deal={index}
                    type="button"
                    onClick={() => setPicked((p) => (p === index ? null : index))}
                    title={detail(index)}
                    aria-label={detail(index)}
                    aria-current={cur ? 'step' : undefined}
                    className="relative grid shrink-0 place-items-center rounded-[8px] font-display font-black tabular leading-none"
                    style={{
                      width: chipW,
                      height: chipH,
                      fontSize: fs,
                      color: cur ? 'var(--color-accent-fg)' : done ? 'var(--color-fg-muted)' : def.tint,
                      opacity: done ? 0.55 : 1,
                      boxShadow: cur || done ? undefined : `inset 0 0 0 1.5px color-mix(in srgb, ${def.tint} 40%, transparent)`,
                      background: done ? 'rgb(255 255 255 / .05)' : undefined,
                    }}
                  >
                    {cur && (
                      <motion.span
                        layoutId={`roadmap-cur-${variant}`}
                        className="absolute inset-0 rounded-[8px] bg-accent"
                        style={{ boxShadow: '0 0 0 2px var(--color-accent-hi), 0 0 14px 2px color-mix(in srgb, var(--color-accent) 65%, transparent)' }}
                        transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                      />
                    )}
                    <span className="relative">{label}</span>
                    {done && pts != null && (
                      <span
                        className="absolute -bottom-[3px] left-1/2 h-[5px] w-[5px] -translate-x-1/2 rounded-full"
                        style={{ background: pts > 0 ? 'var(--color-win)' : pts < 0 ? 'var(--color-loss)' : 'var(--color-fg-muted)' }}
                      />
                    )}
                    {cur && !strip && (
                      <span className="absolute -top-[15px] left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-extrabold uppercase tracking-wide text-accent">
                        тут
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )

  if (strip)
    return (
      <div className="relative">
        <motion.div
          layoutScroll
          ref={scroller}
          className="no-scrollbar overflow-x-auto py-1"
          style={{
            maskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
            WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 12%, #000 88%, transparent)',
            touchAction: 'pan-x',
          }}
        >
          {body}
        </motion.div>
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
    <div>
      <div className={variant === 'full' ? 'pt-3' : 'pt-1'}>{body}</div>
      {variant === 'full' && (
        <div className="mt-2.5 min-h-[18px] text-xs text-fg-muted">{picked != null ? detail(picked) : current >= 0 ? detail(current) : ''}</div>
      )}
    </div>
  )
}
