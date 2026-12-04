import { AnimatePresence, motion } from 'motion/react'
import type { GameView } from '../protocol'
import { SUIT_NAME } from '../../../lib/cards'
import { MODE_NAME, modeHasBids } from '../cards'
import { SuitIcon } from '../../../components/cards/SuitIcon'
import { ModeIcon } from '../modes'
import { plural } from '../../../lib/format'

interface Props {
  game: GameView
  onMenu: () => void
  onScores: () => void
  darkMultiplier: number
}

export function Hud({ game, onMenu, onScores, darkMultiplier }: Props) {
  const hasBids = modeHasBids(game.mode)
  const bidSum = game.seats.reduce((a, s) => a + (s.bid ?? 0), 0)
  const allBid = game.seats.every((s) => s.bid != null)
  const diff = bidSum - game.hand_size
  // Dark-mode bidding: trump exists but is hidden. A revealed 7♠ means "no trump this deal" (rules §3.5).
  const darkHidden = game.hand_hidden && game.trump_card == null
  const sevenNoTrump = game.trump == null && game.trump_card === '7S'
  const trumpLabel = game.trump
    ? `Козир: ${SUIT_NAME[game.trump]}`
    : darkHidden
      ? 'Козир відкриється після замовлень'
      : sevenNoTrump
        ? 'Козирем випала 7♠ — у цій роздачі козиря немає'
        : 'Без козиря'
  // Trump chip tint: the suit's own colour on dark glass (no white disc on a dark UI).
  const tint = game.trump
    ? game.trump === 'H' || game.trump === 'D'
      ? 'var(--color-suit-red-soft)'
      : 'var(--color-suit-black-soft)'
    : 'var(--color-fg-muted)'
  const live = game.phase === 'bidding' || game.phase === 'playing' || game.phase === 'trick_complete'

  return (
    <header className="relative z-30 flex items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+6px)] sm:px-4">
      <button
        onClick={onMenu}
        aria-label="Меню"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-haze/5 hover:text-fg"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>

      <button onClick={onScores} className="min-w-0 flex-1 text-center" aria-label="Таблиця очок">
        <AnimatePresence mode="wait">
          <motion.div
            key={game.mode}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            className="flex items-center justify-center gap-1.5 font-display text-lg font-extrabold leading-tight text-accent sm:text-xl"
          >
            {game.mode !== 'standard' && <ModeIcon mode={game.mode} size={20} />}
            {MODE_NAME[game.mode]}
            {game.mode === 'dark' && <span className="ml-1 text-sm">×{darkMultiplier}</span>}
          </motion.div>
        </AnimatePresence>
        <div className="mt-0.5 flex items-center justify-center gap-1.5 whitespace-nowrap text-[12px] text-fg-muted tabular sm:text-xs">
          <span>
            {game.deal_index + 1}/{game.deals_total} · {game.hand_size} {plural(game.hand_size, 'карта', 'карти', 'карт')}
          </span>
          {hasBids && live && (
            <span
              className={`rounded-full px-1.5 py-px ring-1 ${
                !allBid
                  ? 'text-fg/80 ring-line/10'
                  : diff > 0
                    ? 'text-warn ring-warn/30'
                    : diff < 0
                      ? 'text-win ring-win/30'
                      : 'text-accent-hi ring-accent/30'
              }`}
            >
              Замовлено {bidSum} з {game.hand_size}
            </span>
          )}
          {!hasBids && <span>· без замовлень</span>}
        </div>
      </button>

      <div
        className="flex h-11 shrink-0 items-center gap-2 rounded-full pl-1.5 pr-3 transition-colors duration-500"
        style={{
          background: `color-mix(in srgb, ${tint} 10%, rgb(255 255 255 / 0.04))`,
          boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${tint} 28%, transparent)`,
        }}
        title={trumpLabel}
        aria-label={trumpLabel}
      >
        <AnimatePresence mode="popLayout">
          <motion.span
            key={game.trump ?? (darkHidden ? 'hidden' : sevenNoTrump ? 'seven' : 'none')}
            initial={{ rotateY: 90, opacity: 0 }}
            animate={{ rotateY: 0, opacity: 1 }}
            exit={{ rotateY: -90, opacity: 0 }}
            transition={{ duration: 0.35 }}
            className="grid h-8 w-8 place-items-center rounded-full"
            style={{
              background: `color-mix(in srgb, ${tint} 16%, transparent)`,
              filter: game.trump ? `drop-shadow(0 0 8px color-mix(in srgb, ${tint} 45%, transparent))` : undefined,
            }}
          >
            {game.trump ? (
              <SuitIcon suit={game.trump} size={19} onDark />
            ) : darkHidden ? (
              <span className="font-display text-lg font-black text-fg/80">?</span>
            ) : sevenNoTrump ? (
              <span className="flex items-center text-[13px] font-black leading-none text-fg/85">
                7<SuitIcon suit="S" size={11} onDark />
              </span>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--color-fg-muted)" strokeWidth="2.4" strokeLinecap="round">
                <circle cx="12" cy="12" r="8" />
                <path d="M6.5 6.5l11 11" />
              </svg>
            )}
          </motion.span>
        </AnimatePresence>
        <span className="hidden flex-col leading-none min-[380px]:flex">
          <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-fg-muted">
            {game.trump || darkHidden ? 'Козир' : sevenNoTrump ? '7♠ · козиря' : 'Козиря'}
          </span>
          <span className="mt-[3px] text-[12.5px] font-bold" style={{ color: game.trump ? tint : 'var(--color-fg)' }}>
            {game.trump ? SUIT_NAME[game.trump] : darkHidden ? 'наосліп' : 'немає'}
          </span>
        </span>
      </div>
    </header>
  )
}
