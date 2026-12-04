import { fmtScore } from '../../../lib/format'
import { AnimatePresence, motion } from 'motion/react'
import type { PlayerInfo } from '../../../protocol'
import type { SeatView } from '../protocol'
import { Avatar } from '../../../components/ui/Avatar'
import { CardBack } from '../../../components/cards/CardBack'
import { BidBadge } from './BidBadge'
import { TurnRing } from '../../../components/table/TurnRing'
import { TakenPile } from './TakenPile'
import { avatarKey } from '../../../lib/avatar'

interface Props {
  player: PlayerInfo | undefined
  seat: SeatView
  avatar: number
  active: boolean
  deadline: number | null
  totalSeconds: number
  hasBids: boolean
  showCards: boolean
  isFirst: boolean
  compact: boolean
  fan?: boolean
  /** Which side of the avatar the taken-tricks pile grows to. */
  pileSide?: 'left' | 'right'
  /** Desktop scale for the name / bid / score labels. */
  ui?: number
}

function MiniFan({ count, w }: { count: number; w: number }) {
  const shown = Math.min(count, 7)
  const spread = shown > 1 ? 44 / (shown - 1) : 0
  return (
    <div className="pointer-events-none absolute left-1/2 top-0" style={{ width: 0, height: 0 }}>
      <AnimatePresence>
        {Array.from({ length: shown }, (_, i) => (
          <motion.div
            key={i}
            className="absolute"
            style={{ width: w, height: w * 1.4, left: -w / 2, top: -w * 1.05, transformOrigin: '50% 120%' }}
            initial={{ opacity: 0, rotate: 0 }}
            animate={{ opacity: 1, rotate: shown > 1 ? -22 + i * spread : 0 }}
            exit={{ opacity: 0, y: 8 }}
            transition={{ duration: 0.25 }}
          >
            <CardBack w={w} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

/** "1" marker: this player was dealt first, bids first and leads first. */
export function FirstBadge() {
  return (
    <span
      title="Перший у роздачі"
      className="absolute -left-1.5 -top-1 grid h-[18px] w-[18px] place-items-center rounded-full bg-accent text-[11px] font-black text-accent-fg shadow ring-2 ring-dusk"
    >
      1
    </span>
  )
}

export function Seat({ player, seat, avatar, active, deadline, totalSeconds, hasBids, showCards, isFirst, compact, fan = true, pileSide = 'right', ui = 1 }: Props) {
  const name = player?.name ?? '—'
  const offline = player ? !player.connected && !player.is_bot : false
  const labels = (
    <>
      <div
        className={`mt-1.5 max-w-full truncate text-center font-medium leading-tight ${compact ? 'text-[12px]' : 'text-sm'} ${
          active ? 'text-accent-hi' : offline ? 'text-fg/60' : 'text-fg/90'
        }`}
      >
        {name}
      </div>
      <div className="mt-1 flex items-center gap-1">
        <BidBadge bid={seat.bid} taken={seat.taken} hasBids={hasBids} />
        <span className={`tabular text-fg-muted ${compact ? 'text-[12px]' : 'text-xs'}`}>{fmtScore(seat.score)}</span>
      </div>
      {offline && <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-loss">офлайн</div>}
    </>
  )
  return (
    <div className={`flex flex-col items-center ${compact ? 'w-[84px]' : 'w-[120px]'}`} style={ui !== 1 ? { width: 120 * ui } : undefined}>
      <div className="relative" style={{ width: avatar, height: avatar }}>
        {fan && showCards && seat.card_count > 0 && <MiniFan count={seat.card_count} w={Math.round(avatar * 0.38)} />}
        <div className="relative">
          <Avatar id={avatarKey(player, seat.player_id)} name={name} size={avatar} bot={player?.is_bot} dim={offline} />
          <TurnRing size={avatar} active={active} deadline={deadline} totalSeconds={totalSeconds} />
        </div>
        {isFirst && <FirstBadge />}
        <TakenPile count={seat.taken} w={Math.round(avatar * 0.36)} side={pileSide} seed={seat.player_id} />
        {showCards && seat.card_count > 0 && (
          <span className="absolute -right-2 -top-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-dusk px-1 text-[11px] font-semibold text-fg ring-1 ring-accent/30 tabular">
            {seat.card_count}
          </span>
        )}
      </div>
      {ui !== 1 ? (
        <div className="flex max-w-full flex-col items-center" style={{ zoom: ui }}>
          {labels}
        </div>
      ) : (
        labels
      )}
    </div>
  )
}
