import { motion } from 'motion/react'
import { useState, type ReactNode } from 'react'
import { useViewport } from '../lib/hooks'
import type { RoomState } from '../protocol'
import { useGame } from '../store/game'
import { navigate } from '../lib/router'
import { Button } from '../components/ui/Button'
import { PlayerList } from '../components/lobby/PlayerList'
import { MatchSettings } from '../components/lobby/Settings'
import { Sheet } from '../components/ui/Sheet'
import { RulesContent } from '../components/table/RulesSheet'

export function Lobby({ room }: { room: RoomState }) {
  const send = useGame((s) => s.send)
  const toast = useGame((s) => s.toast)
  const isHost = room.me === room.host_id
  const n = room.players.length
  const desktop = useViewport().w >= 1024
  const [rules, setRules] = useState(false)
  const [leaving, setLeaving] = useState(false)
  const link = `${location.origin}/r/${room.code}`
  const canShare = typeof navigator.share === 'function' && matchMedia('(pointer: coarse)').matches

  async function invite() {
    if (canShare) {
      try {
        await navigator.share({ title: 'Шанта', text: `Заходь грати в Шанту! Код: ${room.code}`, url: link })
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
    navigate('/')
  }

  const host = room.players.find((p) => p.id === room.host_id)

  const startArea = (desktop: boolean) =>
    isHost && n < 2 ? (
      <div className={`glass flex items-center gap-3 rounded-2xl pl-4 pr-1.5 ${desktop ? 'h-[60px]' : 'h-14'}`}>
        <span className="min-w-0 flex-1 text-sm text-fg/80 lg:text-[15px]">Додай гравця або бота</span>
        <Button variant="primary" className="shrink-0 lg:cursor-pointer" onClick={() => send({ type: 'add_bot' })}>
          + Бот
        </Button>
      </div>
    ) : isHost ? (
      <Button variant="primary" size="lg" className="w-full lg:cursor-pointer" onClick={() => send({ type: 'start' })}>
        {`Почати гру · ${n} ${n < 5 ? 'гравці' : 'гравців'}`}
      </Button>
    ) : (
      <div className="glass flex h-14 items-center justify-center gap-3 rounded-2xl px-4 text-center text-sm text-fg-muted lg:text-[15px]">
        <motion.span
          className="h-2 w-2 shrink-0 rounded-full bg-accent"
          animate={{ opacity: [0.3, 1, 0.3] }}
          transition={{ repeat: Infinity, duration: 1.6 }}
        />
        Чекаємо, поки {host?.name ?? 'хост'} почне гру
      </div>
    )

  const sheets = (
    <>
      <Sheet open={rules} onClose={() => setRules(false)} title="Правила" wide>
        <RulesContent />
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
      <div className="mx-auto w-full max-w-5xl px-4 pb-[calc(env(safe-area-inset-bottom)+140px)] pt-[calc(env(safe-area-inset-top)+12px)] sm:px-6">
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
          <span className="font-display text-xl font-black text-accent">Шанта</span>
          <button onClick={() => setRules(true)} className="h-11 rounded-full px-3 text-sm text-fg-muted hover:bg-haze/5 hover:text-fg">
            Правила
          </button>
        </header>

        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="glass mt-4 rounded-panel px-5 py-6 text-center"
        >
          <div className="text-xs uppercase tracking-[0.22em] text-fg/45">Код кімнати</div>
          <div className="mt-1 font-display font-black tabular text-[44px] leading-none tracking-[0.18em] text-accent sm:text-6xl">
            {room.code}
          </div>
          <Button variant="soft" className="mt-5 w-full sm:w-auto" onClick={invite}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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

        <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
          <section className="glass min-w-0 rounded-panel p-4 sm:p-5">
            <div className="mb-3 flex items-baseline justify-between px-1">
              <h2 className="font-display text-xl font-extrabold text-fg">Гравці</h2>
              <span className="text-sm text-fg/45 tabular">{n} / 6</span>
            </div>
            <PlayerList
              room={room}
              isHost={isHost}
              onAddBot={() => send({ type: 'add_bot' })}
              onRemove={(id) => send({ type: 'remove_player', player_id: id })}
            />
          </section>
          <section className="glass min-w-0 rounded-panel p-4 sm:p-5">
            <div className="mb-4 flex items-baseline justify-between px-1">
              <h2 className="font-display text-xl font-extrabold text-fg">Налаштування партії</h2>
              {!isHost && <span className="text-xs text-fg/40">змінює хост</span>}
            </div>
            <MatchSettings
              config={room.config}
              editable={isHost}
              players={n}
              onChange={(config) => send({ type: 'set_config', config })}
            />
          </section>
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 bg-gradient-to-t from-dusk via-dusk/85 to-transparent px-4 pb-[calc(env(safe-area-inset-bottom)+16px)] pt-10">
        <div className="mx-auto max-w-md">
          {isHost && n < 2 ? (
            <div className="glass flex h-14 items-center gap-3 rounded-2xl pl-4 pr-1.5">
              <span className="min-w-0 flex-1 text-sm text-fg/80">Додай гравця або бота</span>
              <Button variant="primary" className="shrink-0" onClick={() => send({ type: 'add_bot' })}>
                + Бот
              </Button>
            </div>
          ) : isHost ? (
            <Button variant="primary" size="lg" className="w-full" onClick={() => send({ type: 'start' })}>
              {`Почати гру · ${n} ${n < 5 ? 'гравці' : 'гравців'}`}
            </Button>
          ) : (
            <div className="glass flex h-14 items-center justify-center gap-3 rounded-2xl text-sm text-fg-muted">
              <motion.span
                className="h-2 w-2 rounded-full bg-accent"
                animate={{ opacity: [0.3, 1, 0.3] }}
                transition={{ repeat: Infinity, duration: 1.6 }}
              />
              Чекаємо, поки {host?.name ?? 'хост'} почне гру
            </div>
          )}
        </div>
      </div>
    </div>
      {sheets}
    </>
  )
}

/** ≥1024px: app-like 2 panes — sidebar (room + players + start) and the settings pane. */
function DesktopLobby({
  room,
  isHost,
  n,
  start,
  onInvite,
  canShare,
  onLeave,
  onRules,
}: {
  room: RoomState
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
        <span className="font-display text-2xl font-black text-accent">Шанта</span>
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
            <div className="text-[13px] font-semibold uppercase tracking-[0.18em] text-fg/45">Код кімнати</div>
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
            <span className="text-[13px] text-fg/45 tabular">{n} / 6</span>
          </div>
          <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto px-4 pb-3">
            <PlayerList
              room={room}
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
            {!isHost && <span className="text-[13px] text-fg/45">змінює хост</span>}
          </div>
          <MatchSettings
            config={room.config}
            editable={isHost}
            players={n}
            wide
            onChange={(config) => send({ type: 'set_config', config })}
          />
        </motion.main>
      </div>
    </div>
  )
}
