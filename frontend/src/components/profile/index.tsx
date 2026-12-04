import { motion } from 'motion/react'
import type { ReactNode } from 'react'
import type { GamePlayer, GameSummary } from '../../protocol'
import { fmtScore, fmtWhen, plural } from '../../lib/format'
import { navigate } from '../../lib/router'
import { Avatar } from '../ui/Avatar'
import { avatarKey } from '../../lib/avatar'
import { CountUp } from '../ui/CountUp'
import { GameBadge, GameSummaryChips } from '../games/GameBadge'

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
            <span className="ml-1.5 text-xs font-semibold text-fg/60">з {g.players_count}</span>
          </div>
          <div className="mt-0.5 truncate text-xs text-fg-muted">
            {fmtWhen(g.finished_at)}
            {/* games without rounds (Говно) report deals_total = 0 */}
            {g.deals_total > 0 && ` · ${g.deals_total} ${plural(g.deals_total, 'роздача', 'роздачі', 'роздач')}`}
          </div>
        </div>
        <div className="text-right">
          <div className={`font-display text-xl font-black tabular ${g.my_score < 0 ? 'text-loss' : 'text-fg'}`}>{fmtScore(g.my_score)}</div>
          <div className="text-[11px] uppercase tracking-wider text-fg/60">очок</div>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          <GameBadge id={g.game_id} size="xs" />
          <GameSummaryChips game={g} size={15} />
        </span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" className="text-fg/40" aria-hidden>
          <path d="m9 6 6 6-6 6" />
        </svg>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {g.players.map((p) => (
          <PlayerChip key={p.seat} p={p} avatarId={avatarKey(p)} />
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
      className="glass flex min-h-[92px] flex-col rounded-[20px] px-3.5 py-3"
    >
      <div className="truncate text-xs font-semibold uppercase tracking-[0.1em] text-fg/60" title={label}>{label}</div>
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

/** A titled block of a detail page (finished game, game page). */
export function Section({ title, aside, children, className = 'mt-7' }: { title: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={className}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
        <h2 className="font-display text-lg font-extrabold text-fg">{title}</h2>
        {aside && <span className="text-sm text-fg/60">{aside}</span>}
      </div>
      {children}
    </section>
  )
}

/** Label / value row inside a glass list (`divide-y`). */
export function DetailRow({ a, b }: { a: ReactNode; b: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5">
      <span className="text-fg-muted">{a}</span>
      <span className="text-right font-semibold text-fg">{b}</span>
    </div>
  )
}
