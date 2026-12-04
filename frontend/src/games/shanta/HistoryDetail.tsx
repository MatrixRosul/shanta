// Shanta's part of the finished-game page (/games/:id): match map, score table and the settings it was played with.
import { avatarKey } from '../../lib/avatar'
import { plural } from '../../lib/format'
import { DetailRow, Section } from '../../components/profile'
import { Roadmap } from './Roadmap'
import { ScoreTable } from './Scoreboard'
import { MODES, ModeIcons } from './modes'
import type { ModeType, ShantaGameDetail } from './protocol'

export default function ShantaHistoryDetail({ game: g }: { game: ShantaGameDetail }) {
  const columns = [...g.players]
    .sort((a, b) => a.seat - b.seat)
    .map((p) => ({ seat: p.seat, id: avatarKey(p), name: p.name, score: p.score, bot: p.is_bot, me: p.is_me }))
  const cfg = g.config
  const modes = g.modes as ModeType[]
  return (
    <>
      <Section title="Карта партії" aside={`${g.deals_total} ${plural(g.deals_total, 'роздача', 'роздачі', 'роздач')}`}>
        <Roadmap schedule={g.schedule} history={g.history} mySeat={g.my_seat} finished variant="full" />
      </Section>

      <Section title="Таблиця очок">
        <div className="sheet -mx-1 rounded-panel px-5 py-4">
          <ScoreTable columns={columns} history={g.history} />
        </div>
      </Section>

      <Section title="Налаштування">
        <div className="glass divide-y divide-line/5 rounded-panel px-4 text-sm">
          <DetailRow a="Режими" b={<ModeIcons modes={modes} size={16} />} />
          <DetailRow a="Порядок" b={modes.map((m) => MODES[m].label).join(' → ')} />
          {cfg.max_cards ? <DetailRow a="Максимум карт" b={Math.min(cfg.max_cards, Math.floor(36 / g.players_count))} /> : null}
          <DetailRow a="Пік у Стандарті" b={cfg.max_deal_repeats === 'per_player' ? `кожен гравець (×${g.players_count})` : 'один раз'} />
          <DetailRow
            a="Роздач у додаткових режимах"
            b={cfg.extra_mode_deals === 'per_player' ? `кожен гравець (×${g.players_count})` : cfg.extra_mode_deals === 1 ? 'один раз' : cfg.extra_mode_deals}
          />
          <DetailRow a="Множник Тьомки" b={`×${cfg.dark_multiplier}`} />
          <DetailRow a="Час на хід" b={cfg.turn_seconds ? `${cfg.turn_seconds} с` : 'без обмеження'} />
          <DetailRow a="Гравців" b={g.players_count} />
        </div>
      </Section>
    </>
  )
}
