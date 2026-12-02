import { AnimatePresence, motion } from 'motion/react'
import type { RoomState } from '../../protocol'
import { Avatar } from '../ui/Avatar'

interface Props {
  room: RoomState
  isHost: boolean
  onAddBot: () => void
  onRemove: (id: string) => void
}

export function PlayerList({ room, isHost, onAddBot, onRemove }: Props) {
  const empty = Math.max(0, 6 - room.players.length)
  return (
    <ul className="space-y-2">
      <AnimatePresence initial={false}>
        {room.players.map((p) => {
          const me = p.id === room.me
          const host = p.id === room.host_id
          return (
            <motion.li
              key={p.id}
              layout
              initial={{ opacity: 0, x: -16, scale: 0.98 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.98 }}
              transition={{ type: 'spring', stiffness: 420, damping: 34 }}
              className={`flex min-h-16 items-center gap-3 rounded-2xl border px-3 py-2.5 ${
                me ? 'border-accent/35 bg-accent/[0.07]' : 'border-line/12 bg-panel'
              }`}
            >
              <span className="w-4 text-center text-xs text-fg/30 tabular">{p.seat + 1}</span>
              <Avatar id={p.user_id ?? p.id} name={p.name} size={42} bot={p.is_bot} dim={!p.connected && !p.is_bot} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium">{p.name}</span>
                  {me && <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-medium text-accent-hi">Ти</span>}
                </div>
                <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg/45">
                  {host && (
                    <span className="inline-flex items-center gap-1 text-accent/90">
                      <svg width="12" height="12" viewBox="0 0 100 100" fill="currentColor" aria-hidden>
                        <path d="M10 78 L 4 26 L 28 50 L 50 14 L 72 50 L 96 26 L 90 78 Z" />
                      </svg>
                      Хост
                    </span>
                  )}
                  {host && <span className="text-fg/20">·</span>}
                  {p.is_bot ? (
                    'Бот'
                  ) : p.connected ? (
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-win" /> онлайн
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <span className="h-1.5 w-1.5 rounded-full bg-fg/30" /> не в мережі
                    </span>
                  )}
                </div>
              </div>
              {isHost && !host && (
                <button
                  onClick={() => onRemove(p.id)}
                  aria-label={`Прибрати ${p.name}`}
                  className="grid h-11 w-11 place-items-center rounded-full text-fg/40 transition hover:bg-loss/10 hover:text-loss"
                >
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
              )}
            </motion.li>
          )
        })}
      </AnimatePresence>
      {Array.from({ length: empty }, (_, i) => (
        <motion.li
          layout
          key={`empty-${i}`}
          className="flex min-h-16 items-center gap-3 rounded-2xl border border-dashed border-line/10 px-3 py-2.5 text-fg/30"
        >
          <span className="w-4" />
          <div className="grid h-[42px] w-[42px] place-items-center rounded-full border border-dashed border-line/15">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </div>
          <span className="flex-1 text-sm">Вільне місце</span>
          {isHost && i === 0 && (
            <button
              onClick={onAddBot}
              className="h-10 rounded-xl border border-line/25 bg-accent/10 px-3 text-sm font-medium text-accent-hi transition hover:bg-accent/20"
            >
              + Бот
            </button>
          )}
        </motion.li>
      ))}
    </ul>
  )
}
