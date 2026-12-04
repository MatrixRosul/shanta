// Small «which game is this» marks for rooms and history (platform UI; the mark itself comes from the game).
import type { GameId, GameSummary } from '../../protocol'
import { getGameClient, MULTI_GAME } from '../../games/registry'

/** Game mark + title as a pill. Unknown game id → a neutral pill with the raw id (an older client, a newer server). */
export function GameBadge({ id, size = 'sm', className = '' }: { id: GameId; size?: 'xs' | 'sm'; className?: string }) {
  if (!MULTI_GAME) return null
  const g = getGameClient(id)
  const mark = size === 'xs' ? 14 : 17
  return (
    <span
      className={`inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-full bg-chip font-bold text-fg/85 ring-1 ring-line/8 ${
        size === 'xs' ? 'py-0.5 pl-1 pr-2 text-[11px]' : 'py-[3px] pl-1.5 pr-2.5 text-xs'
      } ${className}`}
    >
      {g ? <g.Mark size={mark} /> : <span className="h-2 w-2 rounded-full bg-fg/40" aria-hidden />}
      <span className="truncate">{g?.title ?? id}</span>
    </span>
  )
}

/** The game's own summary chips for a finished match (Shanta: the modes); nothing if the game has none. */
export function GameSummaryChips({ game, size }: { game: GameSummary; size?: number }) {
  const Chips = getGameClient(game.game_id)?.SummaryChips
  return Chips ? <Chips game={game} size={size} /> : null
}
