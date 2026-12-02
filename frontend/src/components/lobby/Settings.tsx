import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ALL_MODES, type MatchConfig, type ModeType } from '../../protocol'
import { MODE_NAME } from '../../lib/cards'
import { plural } from '../../lib/format'
import { dealSchedule } from '../../lib/schedule'
import { MODES, ModeIcon } from '../modes'
import { Roadmap } from '../Roadmap'

const MODE_DESC: Record<ModeType, string> = {
  standard: '1 → X → 1 карт, з замовленням',
  no_trump: 'X карт, без козиря',
  plus: 'Без замовлень, кожна взятка +10',
  minus: 'Без замовлень, кожна взятка −10',
  dark: 'Замовлення наосліп, очки ×',
}

export function countDeals(cfg: MatchConfig, n: number): number {
  return n < 1 ? 0 : dealSchedule(cfg, n).length
}

interface Props {
  config: MatchConfig
  editable: boolean
  players: number
  onChange: (c: MatchConfig) => void
}

export function MatchSettings({ config, editable, players, onChange }: Props) {
  const set = (patch: Partial<MatchConfig>) => onChange({ ...config, ...patch })
  // Local order while dragging; committed to the server on drop.
  const [order, setOrder] = useState(config.modes)
  const orderRef = useRef(order)
  orderRef.current = order
  const modesKey = config.modes.join(',')
  useEffect(() => setOrder(config.modes), [modesKey]) // eslint-disable-line react-hooks/exhaustive-deps
  const commitOrder = () => {
    if (orderRef.current.join(',') !== modesKey) set({ modes: orderRef.current })
  }
  const disabled = ALL_MODES.filter((m) => !config.modes.includes(m))
  const schedule = dealSchedule(config, Math.max(players, 2))
  const deals = schedule.length

  return (
    <div className="space-y-6">
      <Section
        title="Режими"
        aside={editable ? 'Тягни, щоб змінити порядок' : undefined}
      >
        <Reorder.Group
          axis="y"
          values={order}
          onReorder={(modes: ModeType[]) => editable && setOrder(modes)}
          className="space-y-2"
        >
          {order.map((m, i) => (
            <ModeRow
              onDrop={commitOrder}
              key={m}
              mode={m}
              index={i + 1}
              enabled
              editable={editable}
              darkMul={config.dark_multiplier}
              onToggle={() => config.modes.length > 1 && set({ modes: config.modes.filter((x) => x !== m) })}
              canToggle={config.modes.length > 1}
            />
          ))}
        </Reorder.Group>
        {disabled.length > 0 && (
          <div className="mt-2 space-y-2">
            {disabled.map((m) => (
              <ModeRowStatic
                key={m}
                mode={m}
                editable={editable}
                darkMul={config.dark_multiplier}
                onToggle={() => set({ modes: [...config.modes, m] })}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title="Максимальна роздача у Стандарті">
        <Segmented
          editable={editable}
          value={config.max_deal_repeats}
          onChange={(v) => set({ max_deal_repeats: v })}
          options={[
            { value: 'once', label: 'Один раз' },
            { value: 'per_player', label: 'Кожному гравцю' },
          ]}
        />
      </Section>

      <div className="grid grid-cols-2 gap-4">
        <Section title="Роздач у режимі">
          <Stepper
            editable={editable}
            value={config.extra_mode_deals}
            min={1}
            max={12}
            onChange={(v) => set({ extra_mode_deals: v })}
          />
        </Section>
        <Section title="Множник Тьомки">
          <Stepper
            editable={editable}
            value={config.dark_multiplier}
            min={1}
            max={10}
            format={(v) => `×${v}`}
            onChange={(v) => set({ dark_multiplier: v })}
          />
        </Section>
      </div>

      <Section title="Час на хід">
        <Segmented
          editable={editable}
          value={config.turn_seconds}
          onChange={(v) => set({ turn_seconds: v })}
          options={[0, 15, 30, 45, 60, 90].map((s) => ({ value: s, label: s === 0 ? 'Вимк.' : `${s}с` }))}
        />
      </Section>

      <div className="rounded-2xl border border-line/10 bg-night/20 px-4 py-3 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-fg-muted">Карта партії{players < 2 ? ' (для 2 гравців)' : ''}</span>
          <span className="font-semibold text-accent-hi tabular">
            {deals} {plural(deals, 'роздача', 'роздачі', 'роздач')}
          </span>
        </div>
        <div className="mt-2">
          <Roadmap schedule={schedule} variant="preview" />
        </div>
      </div>
    </div>
  )
}

function Section({ title, aside, children }: { title: string; aside?: string; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi/70">{title}</h3>
        {aside && <span className="text-[11px] text-fg/35">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

function Toggle({ on, onClick, disabled, label }: { on: boolean; onClick: () => void; disabled?: boolean; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-accent' : 'bg-haze/10'} disabled:opacity-50`}
    >
      <span
        className={`absolute top-0.5 h-6 w-6 rounded-full bg-fg shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`}
      />
    </button>
  )
}

function ModeRow({
  mode,
  index,
  editable,
  onToggle,
  canToggle,
  darkMul,
  onDrop,
}: {
  onDrop: () => void
  mode: ModeType
  index: number
  enabled: boolean
  editable: boolean
  onToggle: () => void
  canToggle: boolean
  darkMul: number
}) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={mode}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="flex min-h-14 items-center gap-3 rounded-2xl border border-line/15 bg-surface/80 px-3 py-2"
      whileDrag={{ scale: 1.02, boxShadow: 'var(--shadow-card-lg)' }}
    >
      {editable ? (
        <button
          type="button"
          aria-label="Перетягнути"
          onPointerDown={(e) => controls.start(e)}
          className="grid h-11 w-8 shrink-0 cursor-grab touch-none place-items-center text-fg/35 active:cursor-grabbing"
        >
          <svg width="14" height="20" viewBox="0 0 14 20" fill="currentColor" aria-hidden>
            {[3, 10, 17].map((y) => (
              <g key={y}>
                <circle cx="4" cy={y} r="1.6" />
                <circle cx="10" cy={y} r="1.6" />
              </g>
            ))}
          </svg>
        </button>
      ) : (
        <span className="w-2" />
      )}
      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-accent/15 text-xs font-semibold text-accent-hi tabular">
        {index}
      </span>
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ color: MODES[mode].tint, background: `color-mix(in srgb, ${MODES[mode].tint} 12%, transparent)` }}>
        <ModeIcon mode={mode} size={22} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium">{MODE_NAME[mode]}</div>
        <div className="truncate text-xs text-fg/45">
          {MODE_DESC[mode]}
          {mode === 'dark' ? darkMul : ''}
        </div>
      </div>
      {editable && <Toggle on onClick={onToggle} disabled={!canToggle} label={`Вимкнути ${MODE_NAME[mode]}`} />}
    </Reorder.Item>
  )
}

function ModeRowStatic({
  mode,
  editable,
  onToggle,
  darkMul,
}: {
  mode: ModeType
  editable: boolean
  onToggle: () => void
  darkMul: number
}) {
  return (
    <div className="flex min-h-14 items-center gap-3 rounded-2xl border border-dashed border-line/10 px-3 py-2 opacity-55">
      <span className="w-[68px]" />
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-haze/5 text-fg-muted">
        <ModeIcon mode={mode} size={22} accent={false} />
      </span>
      <div className="min-w-0 flex-1">
        <div className="font-medium line-through decoration-white/30">{MODE_NAME[mode]}</div>
        <div className="truncate text-xs text-fg/45">
          {MODE_DESC[mode]}
          {mode === 'dark' ? darkMul : ''}
        </div>
      </div>
      {editable && <Toggle on={false} onClick={onToggle} label={`Увімкнути ${MODE_NAME[mode]}`} />}
    </div>
  )
}

function Segmented<T extends string | number>({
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
  return (
    <div className="flex rounded-2xl border border-line/10 bg-night/25 p-1">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={String(o.value)}
            type="button"
            disabled={!editable}
            onClick={() => onChange(o.value)}
            className={`h-10 min-w-0 flex-1 rounded-xl px-1 text-sm font-medium transition-colors ${
              active ? 'bg-accent/90 text-night shadow' : 'text-fg-muted enabled:hover:text-fg'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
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
  const btn =
    'grid h-11 w-11 place-items-center rounded-xl text-xl text-fg/80 enabled:hover:bg-haze/5 disabled:opacity-25'
  return (
    <div className="flex items-center justify-between rounded-2xl border border-line/10 bg-night/25 p-1">
      {editable && (
        <button type="button" className={btn} disabled={value <= min} onClick={() => onChange(value - 1)} aria-label="Менше">
          −
        </button>
      )}
      <span className="flex-1 text-center text-lg font-semibold text-accent-hi tabular">{format(value)}</span>
      {editable && (
        <button type="button" className={btn} disabled={value >= max} onClick={() => onChange(value + 1)} aria-label="Більше">
          +
        </button>
      )}
    </div>
  )
}
