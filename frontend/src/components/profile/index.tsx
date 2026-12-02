import { motion } from 'motion/react'
import type { GamePlayer, GameSummary, ModeType } from '../../protocol'
import { fmtScore, fmtWhen, plural } from '../../lib/format'
import { navigate } from '../../lib/router'
import { Avatar } from '../ui/Avatar'
import { CountUp } from '../ui/CountUp'
import { MODES, ModeIcon } from '../modes'

const MEDAL = ['var(--color-accent)', 'var(--color-ava-2)', 'var(--color-ava-3)']

export const placeLabel = (p: number) => (p === 1 ? 'Перемога' : `${p} місце`)

/** Place as a medal: 1st amber, 2nd lavender, 3rd pink, the rest a plain chip. */
export function PlaceBadge({ place, size = 40 }: { place: number; size?: number }) {
  const c = MEDAL[place - 1]
  if (!c)
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full bg-chip font-display font-black text-fg-muted ring-1 ring-line/10 tabular"
        style={{ width: size, height: size, fontSize: size * 0.4 }}
        title={placeLabel(place)}
      >
        {place}
      </span>
    )
  return (
    <svg width={size} height={size * 1.12} viewBox="0 0 40 45" className="shrink-0" role="img" aria-label={placeLabel(place)}>
      <path d="M12 26 8 43l6.5-3.5L18 44l3-15z" fill={c} stroke="var(--color-ava-fg)" strokeWidth="2" strokeLinejoin="round" opacity=".85" />
      <path d="M28 26l4 17-6.5-3.5L22 44l-3-15z" fill={c} stroke="var(--color-ava-fg)" strokeWidth="2" strokeLinejoin="round" opacity=".85" />
      <circle cx="20" cy="18" r="15.5" fill={c} stroke="var(--color-ava-fg)" strokeWidth="2.2" />
      <circle cx="20" cy="18" r="11" fill="none" stroke="var(--color-haze)" strokeOpacity=".55" strokeWidth="1.6" />
      <text x="20" y="18.5" textAnchor="middle" dominantBaseline="central" fontSize="15" fontWeight="900" fill="var(--color-ava-fg)" style={{ fontFamily: 'var(--font-display)' }}>
        {place}
      </text>
    </svg>
  )
}

export function ModeIcons({ modes, size = 16 }: { modes: ModeType[]; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      {modes.map((m) => (
        <span key={m} className="grid place-items-center rounded-md p-[3px]" style={{ color: MODES[m].tint, background: `color-mix(in srgb, ${MODES[m].tint} 12%, transparent)` }} title={MODES[m].label}>
          <ModeIcon mode={m} size={size} title={MODES[m].label} />
        </span>
      ))}
    </span>
  )
}

export function PlayerChip({ p, avatarId }: { p: GamePlayer; avatarId: string }) {
  return (
    <span
      className={`inline-flex min-w-0 items-center gap-1.5 rounded-full py-0.5 pl-0.5 pr-2.5 text-[12.5px] ${
        p.is_me ? 'bg-accent/12 text-accent-hi ring-1 ring-accent/30' : 'bg-chip text-fg/85'
      }`}
    >
      <Avatar id={avatarId} name={p.name} size={22} bot={p.is_bot} />
      <span className="max-w-[92px] truncate font-semibold">{p.name}</span>
      <span className="font-bold tabular opacity-80">{fmtScore(p.score)}</span>
    </span>
  )
}

export const avatarIdOf = (g: { id: string }, p: GamePlayer) => p.user_id ?? `${g.id}:${p.seat}`

export function GameRow({ g, index = 0 }: { g: GameSummary; index?: number }) {
  const win = g.my_place === 1
  return (
    <motion.button
      type="button"
      onClick={() => navigate(`/games/${encodeURIComponent(g.id)}`)}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(index, 8) * 0.04, duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
      whileTap={{ scale: 0.985 }}
      className={`glass block w-full rounded-panel p-3.5 text-left transition hover:bg-haze/[0.06] ${win ? 'ring-1 ring-accent/25' : ''}`}
    >
      <div className="flex items-center gap-3">
        <PlaceBadge place={g.my_place} size={40} />
        <div className="min-w-0 flex-1">
          <div className={`font-display text-[17px] font-extrabold leading-tight ${win ? 'text-accent' : 'text-fg'}`}>
            {placeLabel(g.my_place)}
            <span className="ml-1.5 text-xs font-semibold text-fg/40">з {g.players_count}</span>
          </div>
          <div className="mt-0.5 truncate text-xs text-fg-muted">
            {fmtWhen(g.finished_at)} · {g.deals_total} {plural(g.deals_total, 'роздача', 'роздачі', 'роздач')}
          </div>
        </div>
        <div className="text-right">
          <div className={`font-display text-xl font-black tabular ${g.my_score < 0 ? 'text-loss' : 'text-fg'}`}>{fmtScore(g.my_score)}</div>
          <div className="text-[10px] uppercase tracking-wider text-fg/40">очок</div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <ModeIcons modes={g.modes} size={15} />
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="text-fg/30" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {g.players.map((p) => (
          <PlayerChip key={p.seat} p={p} avatarId={avatarIdOf(g, p)} />
        ))}
      </div>
    </motion.button>
  )
}

export function StatCard({
  label,
  value,
  sub,
  delay = 0,
  decimals = 0,
  accent,
}: {
  label: string
  value: number | null
  sub?: string
  delay?: number
  decimals?: number
  accent?: boolean
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
      className="glass rounded-[20px] px-3.5 py-3"
    >
      <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-fg/45">{label}</div>
      <div className={`mt-1 font-display text-[26px] font-black leading-none tabular ${accent ? 'text-accent' : 'text-fg'}`}>
        {value == null ? '—' : decimals ? <CountUpDec value={value} delay={delay + 0.1} /> : <CountUp value={value} delay={delay + 0.1} />}
      </div>
      {sub && <div className="mt-1 text-xs text-fg-muted">{sub}</div>}
    </motion.div>
  )
}

/** CountUp with one decimal (avg place). */
function CountUpDec({ value, delay }: { value: number; delay: number }) {
  return (
    <span className="inline-flex">
      <CountUp value={Math.floor(value)} delay={delay} />
      <span>,{Math.round((value % 1) * 10)}</span>
    </span>
  )
}
