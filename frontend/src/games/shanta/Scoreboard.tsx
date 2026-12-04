import { fmtScore } from '../../lib/format'
import type { PlayerInfo } from '../../protocol'
import type { GameView, HistoryEntry } from './protocol'
import { MODE_NAME, modeHasBids } from './cards'
import { SuitIcon } from '../../components/cards/SuitIcon'
import { signed } from '../../lib/format'
import { Avatar } from '../../components/ui/Avatar'
import { MODES, ModeIcon } from './modes'
import { Roadmap } from './Roadmap'
import { avatarKey } from '../../lib/avatar'

interface Props {
  game: GameView
  players: PlayerInfo[]
  me: string
}

export interface ScoreColumn {
  seat: number
  /** Avatar colour seed. */
  id: string
  name: string
  score: number
  bot?: boolean
  me?: boolean
}

export function Scoreboard({ game, players, me }: Props) {
  const nameOf = (seat: number) => players.find((p) => p.seat === seat)?.name ?? `#${seat + 1}`
  const columns: ScoreColumn[] = game.seats.map((s) => ({
    seat: s.seat,
    id: avatarKey(players.find((p) => p.seat === s.seat), s.player_id),
    bot: players.find((p) => p.seat === s.seat)?.is_bot,
    name: nameOf(s.seat),
    score: s.score,
    me: s.player_id === me,
  }))
  const mySeat = game.seats.find((s) => s.player_id === me)?.seat
  return (
    <>
      {game.schedule?.length > 0 && (
        <div className="mb-5">
          <Roadmap
            schedule={game.schedule}
            current={game.deal_index}
            finished={game.phase === 'finished'}
            history={game.history}
            mySeat={mySeat}
            variant="full"
          />
        </div>
      )}
      <ScoreTable columns={columns} history={game.history} />
    </>
  )
}

/** Per-deal score table (points, bid/taken, running total) with a sticky first column. */
export function ScoreTable({ columns, history }: { columns: ScoreColumn[]; history: HistoryEntry[] }) {
  const seats = columns
  const leader = Math.max(...seats.map((s) => s.score))
  return (
    <>
      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm tabular">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-[rgb(38_40_74/0.94)] pb-3 pl-1 pr-4 text-left align-bottom text-[11px] font-semibold uppercase tracking-wider text-fg/60">
                Роздача
              </th>
              {seats.map((s) => (
                <th key={s.seat} className="min-w-[66px] px-1.5 pb-3 align-bottom">
                  <div className="flex flex-col items-center gap-1">
                    <Avatar id={s.id} name={s.name} size={30} bot={s.bot} />
                    <span className={`max-w-[84px] truncate text-xs font-medium ${s.me ? 'text-accent-hi' : 'text-fg/80'}`}>
                      {s.name}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.length === 0 && (
              <tr>
                <td colSpan={seats.length + 1} className="py-8 text-center text-fg-muted">
                  Ще не зіграно жодної роздачі
                </td>
              </tr>
            )}
            {history.map((h) => (
              <tr key={h.deal_index} className="group">
                <td className="sticky left-0 z-10 border-t border-line/5 bg-[rgb(38_40_74/0.94)] py-2 pl-1 pr-4">
                  <div className="flex items-center gap-2 whitespace-nowrap">
                    <span className="w-5 text-right text-fg/60">{h.deal_index + 1}</span>
                    <span
                      className="grid h-6 w-6 place-items-center rounded-md"
                      style={{
                        color: MODES[h.mode].tint,
                        background: `color-mix(in srgb, ${MODES[h.mode].tint} 12%, transparent)`,
                      }}
                      title={MODE_NAME[h.mode]}
                    >
                      <ModeIcon mode={h.mode} size={16} title={MODE_NAME[h.mode]} />
                    </span>
                    <span className="min-w-4 text-xs text-fg-muted" title="Карт у роздачі">{h.hand_size}</span>
                    {h.trump && <SuitIcon suit={h.trump} size={11} onDark />}
                  </div>
                </td>
                {seats.map((s) => {
                  const r = h.results.find((x) => x.seat === s.seat)
                  if (!r) return <td key={s.seat} className="border-t border-line/5" />
                  return (
                    <td key={s.seat} className="border-t border-line/5 px-1.5 py-1.5 text-center">
                      <div
                        className={`font-semibold ${r.points > 0 ? 'text-win' : r.points < 0 ? 'text-loss' : 'text-fg-muted'}`}
                      >
                        {signed(r.points)}
                      </div>
                      <div className="text-[11px] text-fg/60">
                        {modeHasBids(h.mode) ? `${r.taken}/${r.bid ?? '–'}` : `${r.taken}`} · {fmtScore(r.total)}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 bg-[rgb(38_40_74/0.94)] pt-3 pl-1 pr-4 text-[11px] font-semibold uppercase tracking-wider text-accent-hi">
                Разом
              </td>
              {seats.map((s) => (
                <td key={s.seat} className="pt-3 text-center">
                  <span
                    className={`inline-block min-w-12 rounded-full px-2 py-1 text-base font-bold ${
                      s.score === leader && history.length > 0
                        ? 'bg-accent/20 text-accent-hi ring-1 ring-accent/40'
                        : 'text-fg'
                    }`}
                  >
                    {fmtScore(s.score)}
                  </span>
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  )
}
