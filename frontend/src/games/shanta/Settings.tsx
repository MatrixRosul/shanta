import { AnimatePresence, LayoutGroup, motion, Reorder, useDragControls, useReducedMotion } from 'motion/react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { ALL_MODES, type MatchConfig, type ModeType } from './protocol'
import { MODE_NAME } from './cards'
import { plural } from '../../lib/format'
import { dealSchedule, extraDeals, handCap, maxHand, type DealSpec } from './schedule'
import { MODES, ModeIcon } from './modes'
import { Roadmap } from './Roadmap'
import { Segmented } from '../../components/ui/Segmented'

const deals = (n: number) => `${n} ${plural(n, 'роздача', 'роздачі', 'роздач')}`

/**
 * Honest rough estimate: ~25 s of setup/bidding per deal + ~4 s per card played by each player.
 * Rounded to 5 minutes.
 */
function estimate(schedule: DealSpec[], players: number): string {
  const sec = schedule.reduce((t, d) => t + 25 + d.hand_size * players * 4, 0)
  const min = Math.max(5, Math.round(sec / 60 / 5) * 5)
  const h = Math.floor(min / 60)
  const m = min % 60
  return h ? (m ? `≈ ${h} год ${m} хв` : `≈ ${h} год`) : `≈ ${m} хв`
}

interface Props {
  config: MatchConfig
  editable: boolean
  /** Seats taken (humans + bots). */
  players: number
  /** Desktop pane: bigger roadmap, modes | controls in two columns on wide screens. */
  wide?: boolean
  onChange: (c: MatchConfig) => void
}

export function MatchSettings({ config, editable, players, wide, onChange }: Props) {
  const set = (patch: Partial<MatchConfig>) => onChange({ ...config, ...patch })
  const reduce = useReducedMotion()
  // Local order while dragging; committed to the server on drop.
  const [order, setOrder] = useState(config.modes)
  const orderRef = useRef(order)
  orderRef.current = order
  const modesKey = config.modes.join(',')
  useEffect(() => setOrder(config.modes), [modesKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const commitOrder = () => {
    if (orderRef.current.join(',') !== modesKey) set({ modes: orderRef.current })
  }
  const move = (m: ModeType, d: -1 | 1) => {
    const i = config.modes.indexOf(m)
    const j = i + d
    if (i < 0 || j < 0 || j >= config.modes.length) return
    const next = [...config.modes]
    ;[next[i], next[j]] = [next[j], next[i]]
    setOrder(next)
    set({ modes: next })
  }
  const disabled = ALL_MODES.filter((m) => !config.modes.includes(m))

  // Toggling a mode would move its row (enabled rows on top, disabled below), so the next tap
  // in the same spot would hit a different mode. Freeze the visual order while the user is
  // toggling; re-sort when the mouse leaves the list or ~2.5 s after the last touch toggle.
  const [frozen, setFrozen] = useState<ModeType[] | null>(null)
  const thaw = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => clearTimeout(thaw.current), [])
  const rows = frozen ? [...frozen, ...ALL_MODES.filter((m) => !frozen.includes(m))] : [...order.filter((m) => config.modes.includes(m)), ...config.modes.filter((m) => !order.includes(m)), ...disabled]
  // …and keep the list itself from jumping: the roadmap above can't shrink while frozen, and if it
  // grows the scroll position is compensated, so the toggle stays under the finger.
  const roadRef = useRef<HTMLDivElement>(null)
  const [lockH, setLockH] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = roadRef.current
    if (lockH == null || !el) return
    let h = el.offsetHeight
    const sp = scrollParent(el)
    const ro = new ResizeObserver(() => {
      const d = el.offsetHeight - h
      h = el.offsetHeight
      if (Math.abs(d) > 0.5) sp.scrollBy(0, d)
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [lockH])
  const toggle = (m: ModeType, on: boolean, touch: boolean) => {
    if (!frozen) setLockH(roadRef.current?.offsetHeight ?? null)
    setFrozen((f) => f ?? rows)
    clearTimeout(thaw.current)
    // Mouse: re-sort when the pointer leaves the list. Touch has no hover, so wait for a pause.
    if (touch) thaw.current = setTimeout(unfreeze, 2500)
    set({ modes: on ? [...config.modes, m] : config.modes.filter((x) => x !== m) })
  }
  const unfreeze = () => {
    clearTimeout(thaw.current)
    setFrozen(null)
    setLockH(null)
  }

  // Preview player count: the real seats, or a picked "what if" when fewer than 2 are in the room.
  const [whatIf, setWhatIf] = useState(4)
  const n = players >= 2 ? players : whatIf
  const N = Math.max(2, players >= 2 ? players : whatIf)
  const schedule = dealSchedule({ ...config, modes: order }, n)
  const full = maxHand(n)
  const x = handCap(config, n)
  const capped = x < full

  const meta = (m: ModeType) => {
    if (m === 'standard') {
      const c = 2 * (x - 1) + (config.max_deal_repeats === 'per_player' ? n : 1)
      return `1→${x}→1 · ${deals(c)}`
    }
    const k = extraDeals(config, n)
    return `${deals(k)} по ${x}${m === 'dark' ? ` · ×${config.dark_multiplier}` : ''}`
  }

  const extraKind = config.extra_mode_deals === 'per_player' ? 'per_player' : config.extra_mode_deals === 1 ? 'once' : 'custom'
  const [customOpen, setCustomOpen] = useState(extraKind === 'custom')
  const extraSel = extraKind === 'once' && customOpen ? 'custom' : extraKind
  const darkOn = config.modes.includes('dark')
  const spring = { type: 'spring', stiffness: 460, damping: 36 } as const

  return (
    <div className="space-y-6">
      {/* ---- roadmap: the result of everything below ---- */}
      <div
        ref={roadRef}
        style={frozen && lockH ? { minHeight: lockH } : undefined}
        className={`rounded-2xl border border-accent/15 bg-night/25 ${wide ? 'p-5' : 'p-3.5 sm:p-4'}`}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <h3 className="font-display text-base font-extrabold text-fg lg:text-[18px]">Карта партії</h3>
          <span className="text-xs text-fg-muted tabular lg:text-[14px]">
            {n} {plural(n, 'гравець', 'гравці', 'гравців')} · {deals(schedule.length)} · {estimate(schedule, n)}
          </span>
        </div>
        {players < 2 && (
          <div className="mt-2.5 flex items-center gap-2">
            <span className="shrink-0 text-xs text-fg-muted">для скількох гравців</span>
            <div className="flex flex-1 rounded-xl border border-line/10 bg-night/30 p-0.5">
              {[2, 3, 4, 5, 6].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setWhatIf(k)}
                  aria-pressed={whatIf === k}
                  className={`relative h-10 flex-1 rounded-[10px] text-sm font-bold tabular transition-colors ${whatIf === k ? 'text-accent-fg' : 'text-fg-muted hover:text-fg'}`}
                >
                  {whatIf === k && <motion.span layoutId="whatif" className="absolute inset-0 rounded-[10px] bg-accent" transition={spring} />}
                  <span className="relative">{k}</span>
                </button>
              ))}
            </div>
          </div>
        )}
        <div className="mt-3">
          <Roadmap schedule={schedule} variant={wide ? 'hero' : 'preview'} />
        </div>
      </div>

      <div className={wide ? 'grid grid-cols-1 items-start gap-6 xl:grid-cols-2' : 'space-y-6'}>
      {/* ---- modes ---- */}
      <div>
      <Section title="Режими" aside={editable ? 'Порядок — перетягуванням' : undefined}>
        <LayoutGroup id="modes">
          <Reorder.Group
            axis="y"
            values={order}
            onReorder={(modes: ModeType[]) => editable && setOrder(modes)}
            onPointerLeave={(e) => e.pointerType === 'mouse' && frozen && unfreeze()}
            className="space-y-2"
          >
            {rows.map((m) =>
              config.modes.includes(m) ? (
                <ModeRow
                  key={m}
                  mode={m}
                  meta={meta(m)}
                  editable={editable}
                  onDrop={commitOrder}
                  onDragStart={unfreeze}
                  onMove={(d) => move(m, d)}
                  onToggle={(touch) => config.modes.length > 1 && toggle(m, false, touch)}
                  locked={config.modes.length <= 1}
                />
              ) : (
                <motion.li
                  key={m}
                  layoutId={reduce ? undefined : `mode-${m}`}
                  transition={spring}
                  className="flex min-h-[60px] items-center gap-2.5 rounded-2xl border border-dashed border-line/15 py-2 pl-1 pr-1.5"
                >
                  {editable ? <span className="w-6 shrink-0" /> : <span className="w-1.5" />}
                  <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-haze/5 text-fg/50">
                    <ModeIcon mode={m} size={20} accent={false} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="whitespace-nowrap font-bold text-fg/70 lg:text-[16px]">{MODE_NAME[m]}</div>
                    <div className="truncate text-xs text-fg/60 lg:text-[13px]">вимкнено</div>
                  </div>
                  {editable && <Toggle on={false} onClick={(touch) => toggle(m, true, touch)} label={`Увімкнути ${MODE_NAME[m]}`} />}
                </motion.li>
              ),
            )}
          </Reorder.Group>
        </LayoutGroup>
      </Section>
      </div>

      <div className="space-y-6">
      {/* ---- deals ---- */}
      <Section title="Роздачі">
        <div className="space-y-4">
          <Field label="Максимум карт" hint={capped ? `пік — ${x} з ${full} можливих` : `усі, що діляться порівну: ${full}`}>
            <Segmented
              editable={editable}
              value={capped ? 'custom' : 'all'}
              onChange={(v) => set({ max_cards: v === 'all' ? null : Math.max(1, Math.min(full - 1, x === full ? full - 1 : x)) })}
              options={[
                { value: 'all', label: `Усі · ${full}` },
                { value: 'custom', label: 'Менше…' },
              ]}
            />
            <AnimatePresence initial={false}>
              {capped && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.22 }}
                  className="overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <span className="text-sm text-fg-muted">Карт на піку</span>
                    <Stepper editable={editable} value={x} min={1} max={full} onChange={(v) => set({ max_cards: v >= full ? null : v })} />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Field>
          {config.modes.includes('standard') && (
            <Field label="Пік у Стандарті" hint={`роздача з ${x} карт`}>
              <Segmented
                editable={editable}
                value={config.max_deal_repeats}
                onChange={(v) => set({ max_deal_repeats: v })}
                options={[
                  { value: 'once', label: 'Раз' },
                  { value: 'per_player', label: `Кожен гравець ×${N}` },
                ]}
              />
            </Field>
          )}
          <Field label="Додаткові режими" hint="роздач у кожному">
            <Segmented
              editable={editable}
              value={extraSel}
              onChange={(v) => {
                setCustomOpen(v === 'custom')
                if (v === 'once') set({ extra_mode_deals: 1 })
                else if (v === 'per_player') set({ extra_mode_deals: 'per_player' })
                else if (typeof config.extra_mode_deals !== 'number' || config.extra_mode_deals === 1) set({ extra_mode_deals: Math.min(12, N) })
              }}
              options={[
                { value: 'once', label: 'Раз' },
                { value: 'per_player', label: `Кожен ×${N}` },
                { value: 'custom', label: 'Своє…' },
              ]}
            />
            <AnimatePresence initial={false}>
              {extraSel === 'custom' && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: reduce ? 0 : 0.22 }}
                  className="overflow-hidden"
                >
                  <div className="flex items-center justify-between gap-3 pt-2">
                    <span className="text-sm text-fg-muted">Скільки роздач</span>
                    <Stepper
                      editable={editable}
                      value={typeof config.extra_mode_deals === 'number' ? config.extra_mode_deals : N}
                      min={1}
                      max={12}
                      onChange={(v) => set({ extra_mode_deals: v })}
                    />
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </Field>
        </div>
      </Section>

      {/* ---- other ---- */}
      <Section title="Гра">
        <div className="space-y-4">
          <AnimatePresence initial={false}>
            {darkOn && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: reduce ? 0 : 0.22 }}
                className="overflow-hidden"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-fg lg:text-[15px]">Множник Тьомки</div>
                    <div className="text-xs text-fg-muted lg:text-[13px]">очки за наосліп</div>
                  </div>
                  <Stepper editable={editable} value={config.dark_multiplier} min={1} max={10} format={(v) => `×${v}`} onChange={(v) => set({ dark_multiplier: v })} />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
          <Field label="Час на хід">
            <Segmented
              editable={editable}
              value={config.turn_seconds}
              onChange={(v) => set({ turn_seconds: v })}
              options={[0, 15, 30, 45, 60, 90].map((s) => ({ value: s, label: s === 0 ? 'Вимк.' : `${s}с` }))}
            />
          </Field>
        </div>
      </Section>
      </div>
      </div>
    </div>
  )
}

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2.5 flex items-baseline justify-between gap-2 px-0.5">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi/70 lg:text-[13px]">{title}</h3>
        {aside && <span className="text-xs text-fg/60 lg:text-[13px]">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline gap-2 px-0.5">
        <span className="text-sm font-semibold text-fg lg:text-[15px]">{label}</span>
        {hint && <span className="truncate text-xs text-fg-muted lg:text-[13px]">{hint}</span>}
      </div>
      {children}
    </div>
  )
}

/** Switch with a 40×56 hit area. `locked` keeps it visibly ON with a padlock instead of a greyed-out look. */
function Toggle({ on, onClick, locked, label }: { on: boolean; onClick: (touch: boolean) => void; locked?: boolean; label: string }) {
  const touch = useRef(false)
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={locked ? `${label}: потрібен хоча б один режим` : label}
      aria-disabled={locked || undefined}
      onPointerDown={(e) => (touch.current = e.pointerType !== 'mouse')}
      onClick={() => !locked && onClick(touch.current)}
      title={locked ? 'Потрібен хоча б один режим' : undefined}
      className={`group grid h-10 w-14 shrink-0 place-items-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${locked ? 'cursor-not-allowed' : 'lg:cursor-pointer'}`}
    >
      <span className={`relative block h-7 w-12 rounded-full transition-colors ${on ? (locked ? 'bg-accent/55' : 'bg-accent') : 'bg-haze/15 group-hover:bg-haze/20'}`}>
        <motion.span
          className="absolute top-0.5 grid h-6 w-6 place-items-center rounded-full bg-fg text-accent-lo shadow"
          initial={false}
          animate={{ left: on ? 22 : 2 }}
          transition={{ type: 'spring', stiffness: 600, damping: 36 }}
        >
          {locked && (
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <rect x="5" y="11" width="14" height="10" rx="2" />
              <path d="M8 11V8a4 4 0 0 1 8 0v3" />
            </svg>
          )}
        </motion.span>
      </span>
    </button>
  )
}

function ModeRow({
  mode,
  meta,
  editable,
  onToggle,
  locked,
  onDrop,
  onDragStart,
  onMove,
}: {
  mode: ModeType
  meta: string
  editable: boolean
  onToggle: (touch: boolean) => void
  locked: boolean
  onDrop: () => void
  onDragStart: () => void
  onMove: (d: -1 | 1) => void
}) {
  const controls = useDragControls()
  const reduce = useReducedMotion()
  const tint = MODES[mode].tint
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault()
      onMove(e.key === 'ArrowUp' ? -1 : 1)
      requestAnimationFrame(() => (e.target as HTMLElement).focus())
    }
  }
  return (
    <Reorder.Item
      value={mode}
      layoutId={reduce ? undefined : `mode-${mode}`}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      transition={{ type: 'spring', stiffness: 460, damping: 36 }}
      className="flex min-h-[60px] items-center gap-2.5 rounded-2xl border border-line/12 bg-surface/70 py-2 pl-1 pr-1.5"
      whileDrag={{ scale: 1.02, boxShadow: 'var(--shadow-card-lg)', zIndex: 5 }}
    >
      {editable ? (
        <button
          type="button"
          aria-label={`Перемістити ${MODE_NAME[mode]} (стрілки вгору/вниз)`}
          onPointerDown={(e) => {
            onDragStart()
            controls.start(e)
          }}
          onKeyDown={onKey}
          className="-my-2 grid w-6 shrink-0 cursor-grab touch-none place-items-center self-stretch rounded-lg text-fg/45 hover:text-fg/70 focus-visible:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50 active:cursor-grabbing"
        >
          <svg width="10" height="16" viewBox="0 0 10 16" fill="currentColor" aria-hidden>
            {[2.5, 8, 13.5].map((y) => (
              <g key={y}>
                <circle cx="2.5" cy={y} r="1.4" />
                <circle cx="7.5" cy={y} r="1.4" />
              </g>
            ))}
          </svg>
        </button>
      ) : (
        <span className="w-1.5" />
      )}
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl" style={{ color: tint, background: `color-mix(in srgb, ${tint} 13%, transparent)` }}>
        <ModeIcon mode={mode} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="whitespace-nowrap font-bold leading-tight text-fg lg:text-[16px]">{MODE_NAME[mode]}</div>
        <div className="text-xs leading-snug tabular text-fg-muted lg:text-[13px]">{meta}</div>
        {editable && locked && <div className="text-xs leading-snug text-accent-hi/90 lg:text-[13px]">потрібен хоча б один режим</div>}
      </div>
      {editable && <Toggle on onClick={onToggle} locked={locked} label={`Вимкнути ${MODE_NAME[mode]}`} />}
    </Reorder.Item>
  )
}

function Stepper({
  value,
  min,
  max,
  onChange,
  editable,
  format = String,
}: {
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  editable: boolean
  format?: (v: number) => string
}) {
  const btn = 'grid h-10 w-10 place-items-center rounded-xl text-lg text-fg/80 enabled:hover:bg-haze/8 disabled:opacity-25'
  return (
    <div className="flex shrink-0 items-center rounded-2xl border border-line/10 bg-night/25 p-0.5">
      {editable && (
        <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Менше">
          −
        </button>
      )}
      <span className="min-w-10 px-1 text-center text-base font-bold text-accent-hi tabular">{format(value)}</span>
      {editable && (
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Більше">
          +
        </button>
      )}
    </div>
  )
}

/** Nearest scrolling ancestor (the lobby page itself scrolls on phones, the settings pane on desktop). */
function scrollParent(el: HTMLElement): { scrollBy: (x: number, y: number) => void } {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p
  }
  return window
}
