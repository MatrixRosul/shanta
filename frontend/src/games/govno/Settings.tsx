// Host's match settings in the lobby: only the turn timer (rules §3.3). Same visual language as Shanta's settings.
import type { LobbySettingsProps } from '../types'
import type { GovnoConfig } from './protocol'
import { Segmented } from '../../components/ui/Segmented'
import { plural } from '../../lib/format'

const OPTIONS = [0, 5, 10, 15, 20, 30, 60]

export default function GovnoSettings({ config, editable, players, onChange }: LobbySettingsProps<GovnoConfig>) {
  const n = Math.max(2, Math.min(6, players))
  const each = Math.floor(36 / n)
  const t = config.turn_seconds
  // A server value outside the presets still shows up as its own pill.
  const options = (OPTIONS.includes(t) ? OPTIONS : [...OPTIONS, t].sort((a, b) => a - b)).map((s) => ({
    value: s,
    label: s === 0 ? 'Вимк.' : `${s}с`,
  }))
  return (
    <div className="space-y-6">
      <section>
        <div className="mb-2.5 flex items-baseline justify-between gap-2 px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi/70 lg:text-[13px]">Роздача</h3>
          <span className="text-xs text-fg/60 lg:text-[13px]">
            {players >= 2 ? `${players} ${plural(players, 'гравець', 'гравці', 'гравців')}` : 'від 2 гравців'}
          </span>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-line/12 bg-surface/70 px-4 py-3">
          <span className="font-display text-2xl font-black tabular text-accent-hi">{each}</span>
          <span className="text-sm leading-snug text-fg-muted lg:text-[15px]">
            {plural(each, 'карта', 'карти', 'карт')} кожному лицем донизу
            {36 % n ? ` · ${36 % n} ${plural(36 % n, 'зайва', 'зайві', 'зайвих')} не грає` : ''}
          </span>
        </div>
      </section>
      <section>
        <div className="mb-2.5 px-0.5">
          <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-hi/70 lg:text-[13px]">Темп</h3>
        </div>
        <div className="mb-1.5 flex items-baseline gap-2 px-0.5">
          <span className="text-sm font-semibold text-fg lg:text-[15px]">Час на хід</span>
          <span className="truncate text-xs text-fg-muted lg:text-[13px]">
            {t > 0 ? 'потім сервер кидає карту за гравця' : 'офлайн-гравець — автохід через 60 с'}
          </span>
        </div>
        <Segmented editable={editable} value={t} onChange={(v) => onChange({ ...config, turn_seconds: v })} options={options} />
      </section>
    </div>
  )
}
