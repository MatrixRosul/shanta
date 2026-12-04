// Govno's part of the finished-game page (/games/:id) under the shared podium: places, every taken pile, settings.
import { avatarKey } from '../../lib/avatar'
import { avatarColor, plural } from '../../lib/format'
import { Avatar } from '../../components/ui/Avatar'
import { DetailRow, Section } from '../../components/profile'
import { Palm } from './Art'
import type { GovnoGameDetail } from './protocol'

const cards = (n: number) => `${n} ${plural(n, 'карта', 'карти', 'карт')}`

export default function GovnoHistoryDetail({ game: g }: { game: GovnoGameDetail }) {
  const bySeat = new Map(g.players.map((p) => [p.seat, p]))
  const takes = g.history ?? []
  const totals = [...g.players]
    .map((p) => {
      const mine = takes.filter((t) => t.seat === p.seat)
      return { p, piles: mine.length, cards: mine.reduce((a, t) => a + t.count, 0), falses: mine.filter((t) => t.reason === 'false_slap').length }
    })
    .sort((a, b) => a.p.place - b.p.place)
  const last = Math.max(...g.players.map((p) => p.place))

  return (
    <>
      <Section title="Місця" aside={`${g.players_count} ${plural(g.players_count, 'гравець', 'гравці', 'гравців')}`}>
        <div className="glass divide-y divide-line/5 rounded-panel px-4">
          {totals.map(({ p, piles, cards: c, falses }) => (
            <div key={p.seat} className="flex items-center gap-3 py-2.5">
              <span className={`w-5 text-center font-display font-black tabular ${p.place === 1 ? 'text-accent' : p.place === last ? 'text-loss' : 'text-fg/60'}`}>{p.place}</span>
              <Avatar id={avatarKey(p)} name={p.name} size={30} bot={p.is_bot} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">
                  {p.name}
                  {p.is_me && <span className="ml-1.5 rounded-full bg-accent/15 px-1.5 py-px text-[11px] text-accent-hi">Ти</span>}
                </span>
                <span className="block text-xs text-fg-muted tabular">
                  {piles ? `забрав ${piles} ${plural(piles, 'стопку', 'стопки', 'стопок')} · ${cards(c)}` : 'жодної стопки'}
                  {falses > 0 && ` · хибна рука ×${falses}`}
                </span>
              </span>
              {p.place === last ? (
                <span className="rounded-full bg-loss/15 px-2 py-0.5 text-[11px] font-bold uppercase text-loss">програв</span>
              ) : (
                <span className="text-sm font-bold tabular text-fg/80">{p.score}</span>
              )}
            </div>
          ))}
        </div>
      </Section>

      <Section title="Забрані стопки" aside={takes.length ? `${takes.length}` : undefined}>
        {takes.length === 0 ? (
          <p className="px-1 text-sm text-fg-muted">Ніхто не забирав стопку.</p>
        ) : (
          <ol className="glass divide-y divide-line/5 rounded-panel px-4">
            {takes.map((t, i) => {
              const p = bySeat.get(t.seat)
              const color = avatarColor(avatarKey(p, String(t.seat)))
              return (
                <li key={i} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-6 text-right text-xs text-fg/45 tabular">{i + 1}</span>
                  <Palm size={18} color={color} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{p?.name ?? '—'}</span> <span className="text-fg-muted">забирає {cards(t.count)}</span>
                  </span>
                  {t.reason === 'false_slap' && <span className="shrink-0 rounded-full bg-loss/12 px-2 py-0.5 text-[11px] font-semibold text-loss">хибна рука</span>}
                </li>
              )
            })}
          </ol>
        )}
      </Section>

      <Section title="Налаштування">
        <div className="glass divide-y divide-line/5 rounded-panel px-4 text-sm">
          <DetailRow a="Час на хід" b={g.config?.turn_seconds ? `${g.config.turn_seconds} с` : 'без обмеження'} />
          <DetailRow a="Карт кожному" b={Math.floor(36 / Math.max(2, g.players_count))} />
        </div>
      </Section>
    </>
  )
}
