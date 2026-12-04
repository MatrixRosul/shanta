import { motion, useReducedMotion } from 'motion/react'
import { Suspense, useEffect, useRef, useState, type ReactNode } from 'react'
import { useViewport } from '../lib/hooks'
import { plural } from '../lib/format'
import type { RoomState } from '../protocol'
import { useGame } from '../store/game'
import { navigate } from '../lib/router'
import { Button } from '../components/ui/Button'
import { PlayerList } from '../components/lobby/PlayerList'
import { Sheet } from '../components/ui/Sheet'
import type { GameClient } from '../games/types'
import { useCatalogEntry } from '../games/registry'

/** The room before the match: generic for every game; the settings panel and the rules come from the game. */
export function Lobby({ room, game }: { room: RoomState; game: GameClient }) {
  const send = useGame((s) => s.send)
  const toast = useGame((s) => s.toast)
  const isHost = room.me === room.host_id
  const n = room.players.length
  const limits = useCatalogEntry(game.id)?.players ?? game.players
  const desktop = useViewport().w >= 1024
  const [rules, setRules] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const link = `${location.origin}/r/${room.code}`
  const canShare = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches

  async function invite() {
    if (canShare) {
      try {
        await navigator.share({ title: game.title, text: `Заходь грати: ${game.title}! Код: ${room.code}`, url: link })
        return
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return
      }
    }
    try {
      await navigator.clipboard.writeText(link)
      toast('Посилання скопійовано', 'success')
    } catch {
      toast(link, 'info')
    }
  }

  // The protocol has no "leave" message: we just drop the socket and keep the session,
  // so opening the room link again reconnects to the same seat.
  function leave() {
    navigate(`/play/${game.id}`)
  }

  const host = room.players.find((p) => p.id === room.host_id)
  const reduce = useReducedMotion()

  const startArea = (desktop: boolean) =>
    isHost ? (
      <StartButton n={n} min={limits.min} desktop={desktop} onStart={() => send({ type: 'start' })} />
    ) : (
      <div className="glass flex min-h-14 items-center justify-center gap-3 rounded-2xl px-4 py-2 text-center text-sm text-fg-muted lg:text-[15px]">
        <motion.span
          className="h-2 w-2 shrink-0 rounded-full bg-accent"
          animate={reduce ? undefined : { opacity: [0.3, 1, 0.3] }}
          transition={{ repeat: Infinity, duration: 1.6 }}
        />
        Чекаємо, поки {host?.name ?? 'хост'} почне гру
      </div>
    )

  const sheets = (
    <>
      <Sheet open={rules} onClose={() => setRules(false)} title={`Правила · ${game.title}`} wide>
        <Suspense fallback={<PartFallback />}>
          <game.Rules />
        </Suspense>
      </Sheet>
      <Sheet open={leaving} onClose={() => setLeaving(false)} title="Вийти з кімнати?">
        <p className="text-sm text-fg-muted">Ти залишишся в списку гравців як «не в мережі» і зможеш повернутись за кодом {room.code}.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button onClick={() => setLeaving(false)}>Залишитись</Button>
          <Button variant="danger" onClick={leave}>
            Вийти
          </Button>
        </div>
      </Sheet>
    </>
  )

  if (desktop)
    return (
      <>
        <DesktopLobby
          room={room}
          game={game}
          max={limits.max}
          isHost={isHost}
          n={n}
          start={startArea(true)}
          onInvite={invite}
          canShare={canShare}
          onLeave={() => setLeaving(true)}
          onRules={() => setRules(true)}
        />
        {sheets}
      </>
    )

  return (
    <>
    <div className="felt min-h-dvh-safe px-safe">
      <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(env(safe-area-inset-bottom)+150px)] min-[700px]:pb-[calc(env(safe-area-inset-bottom)+96px)] pt-[calc(env(safe-area-inset-top)+12px)] sm:px-6">
        <header className="flex items-center justify-between">
          <button
            onClick={() => setLeaving(true)}
            className="flex h-11 items-center gap-1.5 rounded-full pl-2 pr-3 text-sm text-fg-muted hover:bg-haze/5 hover:text-fg"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M15 18l-6-6 6-6" />
            </svg>
            Вийти
          </button>
          <span className="font-display text-xl font-black" style={{ color: game.accent }}>{game.title}</span>
          <button onClick={() => setRules(true)} className="h-11 rounded-full px-3 text-sm text-fg-muted hover:bg-haze/5 hover:text-fg">
            Правила
          </button>
        </header>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass mt-4 rounded-panel px-5 py-6 text-center min-[700px]:flex min-[700px]:items-center min-[700px]:gap-4 min-[700px]:py-3.5 min-[700px]:text-left"
        >
          <div className="min-[700px]:flex min-[700px]:min-w-0 min-[700px]:flex-1 min-[700px]:items-baseline min-[700px]:gap-3">
            <div className="text-xs uppercase tracking-[0.22em] text-fg/60">Код кімнати</div>
            <div className="mt-1 font-display font-black tabular text-[44px] leading-none tracking-[0.18em] text-accent min-[700px]:mt-0 min-[700px]:text-[32px]">
              {room.code}
            </div>
          </div>
          <Button variant="soft" className="mt-5 w-full shrink-0 min-[700px]:mt-0 min-[700px]:w-auto" onClick={invite}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              {canShare ? (
                <path d="M4 12v7a2 2 0 002 2h12a2 2 0 002-2v-7M16 6l-4-4-4 4M12 2v13" />
              ) : (
                <>
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                </>
              )}
            </svg>
            {canShare ? 'Запросити друзів' : 'Копіювати посилання'}
          </Button>
        </motion.section>

        <div className="mt-5 grid grid-cols-1 items-start gap-5 min-[700px]:mt-4 min-[700px]:grid-cols-2 min-[700px]:gap-4">
          <section className="glass min-w-0 rounded-panel p-4 sm:p-5">
            <div className="mb-3 flex items-baseline justify-between px-1">
              <h2 className="font-display text-xl font-extrabold text-fg">Гравці</h2>
              <span className="text-sm text-fg/60 tabular">{n} / {limits.max}</span>
            </div>
            <PlayerList
              room={room}
              max={limits.max}
              isHost={isHost}
              onAddBot={() => send({ type: 'add_bot' })}
              onRemove={(id) => send({ type: 'remove_player', player_id: id })}
            />
          </section>
          <section className="glass min-w-0 rounded-panel p-4 sm:p-5">
            <div className="mb-4 flex items-baseline justify-between px-1">
              <h2 className="font-display text-xl font-extrabold text-fg">Налаштування партії</h2>
              {!isHost && <span className="text-xs text-fg/60">змінює хост</span>}
            </div>
            <Suspense fallback={<PartFallback />}>
              <game.LobbySettings
                config={room.config}
                editable={isHost}
                players={n}
                onChange={(config) => send({ type: 'set_config', config })}
              />
            </Suspense>
          </section>
        </div>
      </div>

      {/* Bottom bar: full-width on portrait phones; ≥700px (landscape, tablets) it docks to the right
          column so it never covers the player list. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-dusk via-dusk/85 to-transparent px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-10 min-[700px]:left-auto min-[700px]:w-1/2 min-[700px]:pr-[max(1.5rem,env(safe-area-inset-right))] [@media(max-height:500px)]:pb-[calc(env(safe-area-inset-bottom)+10px)] [@media(max-height:500px)]:pt-4">
        <div className="pointer-events-auto mx-auto max-w-md">{startArea(false)}</div>
      </div>
    </div>
      {sheets}
    </>
  )
}

/** ≥1024px: app-like 2 panes — sidebar (room + players + start) and the settings pane. */
function DesktopLobby({
  room,
  game,
  max,
  isHost,
  n,
  start,
  onInvite,
  canShare,
  onLeave,
  onRules,
}: {
  room: RoomState
  game: GameClient
  max: number
  isHost: boolean
  n: number
  start: ReactNode
  onInvite: () => void
  canShare: boolean
  onLeave: () => void
  onRules: () => void
}) {
  const send = useGame((s) => s.send)
  const navBtn =
    'flex h-10 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-[15px] text-fg-muted transition hover:bg-haze/6 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60'
  return (
    <div className="felt flex h-dvh flex-col overflow-hidden text-[15px]">
      <header className="mx-auto flex w-full max-w-[1180px] shrink-0 items-center justify-between px-6 py-3">
        <button onClick={onLeave} className={navBtn}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M15 18l-6-6 6-6" />
          </svg>
          Вийти
        </button>
        <span className="font-display text-2xl font-black" style={{ color: game.accent }}>{game.title}</span>
        <button onClick={onRules} className={navBtn}>
          Правила
        </button>
      </header>

      <div className="mx-auto grid min-h-0 w-full max-w-[1180px] flex-1 grid-cols-[372px_minmax(0,1fr)] gap-6 px-6 pb-6">
        <motion.aside
          initial={{ opacity: 0, x: -12 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30 }}
          className="glass flex min-h-0 flex-col rounded-panel"
        >
          <div className="shrink-0 border-b border-line/10 px-5 pb-4 pt-5">
            <div className="text-[13px] font-semibold uppercase tracking-[0.18em] text-fg/60">Код кімнати</div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="min-w-0 flex-1 font-display text-[40px] font-black leading-none tracking-[0.14em] text-accent tabular">{room.code}</span>
              <button
                onClick={onInvite}
                title={canShare ? 'Поділитися' : 'Копіювати посилання'}
                aria-label={canShare ? 'Поділитися посиланням' : 'Копіювати посилання'}
                className="flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-line/15 bg-chip px-3.5 text-[14px] font-semibold text-fg/85 transition hover:border-accent/40 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <rect x="9" y="9" width="13" height="13" rx="2" />
                  <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                </svg>
                Посилання
              </button>
            </div>
          </div>

          <div className="flex shrink-0 items-baseline justify-between px-5 pb-2 pt-4">
            <h2 className="font-display text-[19px] font-extrabold text-fg">Гравці</h2>
            <span className="text-[13px] text-fg/60 tabular">{n} / {max}</span>
          </div>
          <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-3">
            <PlayerList
              room={room}
              max={max}
              isHost={isHost}
              onAddBot={() => send({ type: 'add_bot' })}
              onRemove={(id) => send({ type: 'remove_player', player_id: id })}
            />
          </div>
          <div className="shrink-0 border-t border-line/10 p-4">{start}</div>
        </motion.aside>

        <motion.main
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 30, delay: 0.05 }}
          className="glass min-h-0 overflow-y-auto rounded-panel px-6 pb-6 pt-5"
        >
          <div className="mb-4 flex items-baseline justify-between">
            <h2 className="font-display text-[20px] font-extrabold text-fg">Налаштування партії</h2>
            {!isHost && <span className="text-[13px] text-fg/60">змінює хост</span>}
          </div>
          <Suspense fallback={<PartFallback />}>
            <game.LobbySettings
              config={room.config}
              editable={isHost}
              players={n}
              wide
              onChange={(config) => send({ type: 'set_config', config })}
            />
          </Suspense>
        </motion.main>
      </div>
    </div>
  )
}

/** Ignore taps for this long after the seat count changes, so a tap aimed at something that
 *  just moved (a bot row, the «+ Бот» slot) can never start the match by accident. */
const START_GUARD_MS = 900

/**
 * The host's start button. Always the same button in the same place: disabled with a hint
 * until 2 players are seated (bots are added only from the player list), so no other action
 * ever swaps in under the finger.
 */
function StartButton({ n, min, desktop, onStart }: { n: number; min: number; desktop: boolean; onStart: () => void }) {
  const changedAt = useRef(0)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    changedAt.current = performance.now()
  }, [n])
  const ready = n >= min
  return (
    <div>
      {!ready && (
        <p className="mb-2 text-center text-[13px] leading-snug text-fg/75 [@media(max-height:500px)]:mb-1.5">
          Потрібно щонайменше {min} {plural(min, 'гравець', 'гравці', 'гравців')} — додай бота в списку або поклич друзів
        </p>
      )}
      <Button
        variant="primary"
        size="lg"
        className={`w-full lg:cursor-pointer disabled:cursor-not-allowed ${desktop ? '' : '[@media(max-height:500px)]:h-12'}`}
        disabled={!ready}
        onClick={() => {
          if (performance.now() - changedAt.current < START_GUARD_MS) return
          onStart()
        }}
      >
        {ready ? `Почати гру · ${n} ${plural(n, 'гравець', 'гравці', 'гравців')}` : 'Почати гру'}
      </Button>
    </div>
  )
}

/** While a game's lazy part (settings, rules) loads — usually a few ms from cache. */
function PartFallback() {
  return <div className="h-40 animate-pulse rounded-2xl bg-haze/5 motion-reduce:animate-none" aria-busy="true" />
}
