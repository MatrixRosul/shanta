import { fmtScore } from '../lib/format'
import type { GameView, PlayerInfo } from '../protocol'
import { MODE_NAME, modeHasBids } from '../lib/cards'
import { SuitIcon } from './cards/SuitIcon'
import { signed } from '../lib/format'
import { Avatar } from './ui/Avatar'
import { MODES, ModeIcon } from './modes'
import { Roadmap } from './Roadmap'

interface Props {
  game: GameView
  players: PlayerInfo[]
  me: string
}

export function Scoreboard({ game, players, me }: Props) {
  const seats = game.seats
  const nameOf = (seat: number) => players.find((p) => p.seat === seat)?.name ?? `#${seat + 1}`
  const leader = Math.max(...seats.map((s) => s.score))
  const history = game.history

  const mySeat = seats.find((s) => s.player_id === me)?.seat
  return (
    <>
      {game.schedule?.length > 0 && (
        <div className="mb-5">
          <Roadmap
            schedule={game.schedule}
            current={game.deal_index}
            finished={game.phase === 'finished'}
            history={history}
            mySeat={mySeat}
            variant="full"
          />
        </div>
      )}
      <div className="-mx-5 overflow-x-auto px-5 no-scrollbar">
        <table className="w-full min-w-max border-separate border-spacing-0 text-sm tabular">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-surface pb-3 pr-3 text-left text-[11px] font-medium uppercase tracking-wider text-fg/40">
                Роздача
              </th>
              {seats.map((s) => (
                <th key={s.seat} className="min-w-[66px] px-1.5 pb-3 align-bottom">
                  <div className="flex flex-col items-center gap-1">
                    <Avatar id={s.player_id} name={nameOf(s.seat)} size={30} />
                    <span
                      className={`max-w-[84px] truncate text-xs font-medium ${s.player_id === me ? 'text-accent-hi' : 'text-fg/80'}`}
                    >
                      {nameOf(s.seat)}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {history.length === 0 && (
              <tr>
                <td colSpan={seats.length + 1} className="py-8 text-center text-fg/40">
                  Ще не зіграно жодної роздачі
                </td>
              </tr>
            )}
            {history.map((h) => (
              <tr key={h.deal_index} className="group">
                <td className="sticky left-0 z-10 border-t border-line/5 bg-surface py-2 pr-3">
                  <div className="flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-5 text-right text-fg/35">{h.deal_index + 1}</span>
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
                    <span className="text-xs text-fg/50">{h.hand_size}</span>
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
                      <div className="text-[10px] text-fg/40">
                        {modeHasBids(h.mode) ? `${r.bid ?? '–'}/${r.taken}` : `взяв ${r.taken}`} · {fmtScore(r.total)}
                      </div>
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className="sticky left-0 z-10 bg-surface pt-3 pr-3 text-[11px] font-medium uppercase tracking-wider text-accent-hi/70">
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
