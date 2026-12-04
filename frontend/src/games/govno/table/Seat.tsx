import { AnimatePresence, motion } from 'motion/react'
import type { PlayerInfo } from '../../../protocol'
import type { GovnoSeat } from '../protocol'
import { Avatar } from '../../../components/ui/Avatar'
import { TurnRing } from '../../../components/table/TurnRing'
import { avatarKey } from '../../../lib/avatar'
import { avatarColor } from '../../../lib/format'
import { Stack } from './Stack'
import { Palm } from '../Art'

interface Props {
  player: PlayerInfo | undefined
  seat: GovnoSeat
  avatar: number
  active: boolean
  deadline: number | null
  totalSeconds: number
  /** Already slapped in this reaction. */
  slapped: boolean
  /** Which side of the avatar the deck sits on (towards the table centre). */
  side: 'left' | 'right'
  compact: boolean
  ui?: number
}

/** Place badge for a player who got rid of all cards: 1 is gold-ish accent, the rest are quiet. */
export function PlaceBadge({ place, size = 22 }: { place: number; size?: number }) {
  return (
    <span
      className={`grid place-items-center rounded-full font-display font-black leading-none ring-2 ring-dusk tabular ${
        place === 1 ? 'bg-accent text-accent-fg' : 'bg-surface text-fg'
      }`}
      style={{ width: size, height: size, fontSize: size * 0.52 }}
      title={`${place} місце`}
    >
      {place}
    </span>
  )
}

export function Seat({ player, seat, avatar, active, deadline, totalSeconds, slapped, side, compact, ui = 1 }: Props) {
  const name = player?.name ?? '—'
  const offline = player ? !player.connected && !player.is_bot : false
  const key = avatarKey(player, seat.player_id)
  const deckW = Math.round(avatar * 0.5)
  return (
    <div
      className={`flex flex-col items-center transition-[opacity,filter] duration-500 ${compact ? 'w-[84px]' : 'w-[120px]'}`}
      style={{ width: ui !== 1 ? 120 * ui : undefined, opacity: seat.out ? 0.55 : 1, filter: seat.out ? 'saturate(0.5)' : undefined }}
      aria-label={`${name}: ${seat.out ? `вийшов, ${seat.place} місце` : `${seat.card_count} карт`}`}
    >
      <div className="relative" style={{ width: avatar, height: avatar }}>
        <Avatar id={key} name={name} size={avatar} bot={player?.is_bot} dim={offline} />
        <TurnRing size={avatar} active={active} deadline={deadline} totalSeconds={totalSeconds} />
        {!seat.out && (
          <div
            className="absolute top-1/2"
            style={{
              [side === 'right' ? 'left' : 'right']: avatar + 4,
              marginTop: (-deckW * 1.4) / 2 + 2,
              rotate: side === 'right' ? '8deg' : '-8deg',
            }}
          >
            <Stack count={seat.card_count} w={deckW} chipSide={side} />
          </div>
        )}
        <AnimatePresence>
          {seat.out && seat.place != null && (
            <motion.span
              className="absolute -right-1.5 -top-1.5 z-10"
              initial={{ scale: 0, rotate: -40 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 16 }}
            >
              <PlaceBadge place={seat.place} />
            </motion.span>
          )}
          {slapped && (
            <motion.span
              key="slapped"
              className="absolute -bottom-1 -left-2 z-10 grid h-6 w-6 place-items-center rounded-full bg-dusk ring-1 ring-line/15"
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 600, damping: 18 }}
              title="Поставив руку"
            >
              <Palm size={15} color={avatarColor(key)} />
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <div className="flex max-w-full flex-col items-center" style={ui !== 1 ? { zoom: ui } : undefined}>
        <div
          className={`mt-1.5 max-w-full truncate text-center font-medium leading-tight ${compact ? 'text-[12px]' : 'text-sm'} ${
            active ? 'text-accent-hi' : offline ? 'text-fg/60' : 'text-fg/90'
          }`}
        >
          {name}
        </div>
        {seat.out ? (
          <div className="mt-0.5 text-[11px] font-semibold text-fg-muted">{seat.place} місце</div>
        ) : (
          offline && <div className="mt-0.5 text-[11px] font-semibold uppercase tracking-wider text-loss">офлайн</div>
        )}
      </div>
    </div>
  )
}
