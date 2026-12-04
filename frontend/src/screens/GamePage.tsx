// /play/:gameId — one game's page: hero (shared-layout morph from the catalog tile), create a room, how to play,
// my stats and recent matches of this game, rooms of this game I can return to.
import { motion, useReducedMotion } from 'motion/react'
import { Suspense, useEffect, useLayoutEffect, useState } from 'react'
import { ApiError, getBackend } from '../api'
import type { GameSummary, Stats } from '../protocol'
import { useCatalogEntry, type CatalogEntry } from '../games/registry'
import type { GameClient } from '../games/types'
import { createAndOpenRoom } from '../lib/account'
import { PLATFORM_NAME } from '../lib/brand'
import { playersLabel } from '../lib/format'
import { useViewport } from '../lib/hooks'
import { navigate } from '../lib/router'
import { useGame } from '../store/game'
import { Button } from '../components/ui/Button'
import { Sheet } from '../components/ui/Sheet'
import { GameRow, Section, StatCard } from '../components/profile'
import { ActiveRoomsCompact } from '../components/rooms/ActiveRooms'
import { artLayoutId, titleLayoutId } from '../components/games/GameTile'
import { PlayingCard } from '../components/cards/PlayingCard'

const SPRING = { type: 'spring', stiffness: 260, damping: 26 } as const

export function GamePage({ gameId }: { gameId: string }) {
  const entry = useCatalogEntry(gameId)
  // Arriving from a scrolled catalog: start the page at the top (before paint, so the morph starts in place).
  useLayoutEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    document.title = entry ? entry.client.title : PLATFORM_NAME
  }, [entry])
  if (!entry) return <UnknownGame id={gameId} />
  return <Page entry={entry} />
}

function Page({ entry }: { entry: CatalogEntry }) {
  const { client: g, available, players } = entry
  const desktop = useViewport().w >= 1024
  const toast = useGame((s) => s.toast)
  const [rules, setRules] = useState(false)
  const [busy, setBusy] = useState(false)
  const [stats, setStats] = useState<Stats | null | undefined>(undefined)
  const [recent, setRecent] = useState<GameSummary[] | null>(null)

  useEffect(() => {
    let alive = true
    getBackend()
      .then((b) => Promise.all([b.me(), b.myGames(4, 0, g.id)]))
      .then(([me, page]) => {
        if (!alive) return
        setStats(me.stats_by_game[g.id] ?? null)
        setRecent(page.items)
      })
      .catch((e) => {
        if (!alive) return
        setStats(null)
        setRecent([])
        if (!(e instanceof ApiError && e.status === 401)) toast(e instanceof ApiError ? e.message : 'Не вдалося завантажити статистику')
      })
    return () => {
      alive = false
    }
  }, [g.id, toast])

  // Warm the lobby/table chunks: the next tap is most likely «Створити кімнату».
  useEffect(() => {
    if (!available) return
    const t = window.setTimeout(() => {
      void g.LobbySettings.preload()
      void g.Table.preload()
    }, 400)
    return () => window.clearTimeout(t)
  }, [g, available])

  async function create() {
    setBusy(true)
    await createAndOpenRoom(g.id)
    setBusy(false)
  }

  const hero = (
    <div className="flex flex-col items-center text-center">
      <div
        className="relative flex w-full justify-center pt-2"
        style={{ background: `radial-gradient(closest-side at 50% 75%, color-mix(in srgb, ${g.accent} 24%, transparent), transparent)` }}
      >
        <motion.div layoutId={artLayoutId(g.id)} transition={SPRING}>
          <g.Art w={desktop ? 84 : 66} live />
        </motion.div>
      </div>
      <motion.h1
        layoutId={titleLayoutId(g.id)}
        transition={SPRING}
        className="mt-3 font-display text-[44px] font-black leading-none lg:text-[56px]"
        style={{ color: g.accent, textShadow: `0 6px 30px color-mix(in srgb, ${g.accent} 25%, transparent)` }}
      >
        {g.title}
      </motion.h1>
      <motion.p
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="mt-3 max-w-[340px] text-[16px] leading-snug text-fg-muted lg:text-[17px]"
      >
        {g.tagline}
      </motion.p>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.22 }}
        className="mt-4 flex flex-wrap justify-center gap-1.5"
      >
        <span className="rounded-full bg-chip px-2.5 py-1 text-xs font-bold text-fg/90 tabular">{playersLabel(players.min, players.max)}</span>
        {g.facts.map((f) => (
          <span key={f} className="rounded-full border border-line/10 px-2.5 py-1 text-xs font-semibold text-fg/75">
            {f}
          </span>
        ))}
      </motion.div>
      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.25, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
        className="mt-6 w-full"
      >
        <Button
          variant="primary"
          size="lg"
          className="w-full lg:h-16 lg:text-[19px]"
          disabled={busy || !available}
          onClick={() => void create()}
        >
          {!available ? 'Скоро' : busy ? 'Створюємо…' : 'Створити кімнату'}
        </Button>
        <p className="mt-2.5 text-[13px] text-fg/60">
          {available ? 'Ти станеш хостом — поклич друзів за посиланням або додай ботів' : 'Ця гра ще готується — зазирни трохи згодом'}
        </p>
      </motion.div>
    </div>
  )

  const body = (
    <>
      <ActiveRoomsCompact gameId={g.id} title="Твої кімнати" />

      <Section title="Як грати" className="">
        <HowTo game={g} onRules={() => setRules(true)} />
      </Section>

      <Section title="Твоя статистика">
        <GameStats stats={stats} />
      </Section>

      {(recent === null || recent.length > 0) && (
        <Section
          title="Останні партії"
          aside={
            <button onClick={() => navigate('/me')} className="font-semibold text-accent-hi hover:underline">
              Уся історія →
            </button>
          }
        >
          <div className="space-y-2.5">
            {recent
              ? recent.map((r, i) => <GameRow key={r.id} g={r} index={i} />)
              : [0, 1].map((i) => <div key={i} className="glass h-[132px] animate-pulse rounded-panel opacity-60 motion-reduce:animate-none" />)}
          </div>
        </Section>
      )}
    </>
  )

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <TopBar />
      <div className="mx-auto w-full max-w-md px-5 pb-[calc(env(safe-area-inset-bottom)+32px)] sm:max-w-xl lg:grid lg:max-w-[1040px] lg:grid-cols-[minmax(0,440px)_minmax(0,1fr)] lg:items-start lg:gap-10 lg:px-8">
        <section className="lg:glass lg:sticky lg:top-6 lg:rounded-[32px] lg:px-8 lg:pb-8 lg:pt-6" aria-label={g.title}>
          {hero}
        </section>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.18, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
          className="mt-8 lg:mt-0"
        >
          {body}
        </motion.div>
      </div>

      <Sheet open={rules} onClose={() => setRules(false)} title={`Правила · ${g.title}`} wide>
        <Suspense fallback={<div className="h-40 animate-pulse rounded-2xl bg-haze/5 motion-reduce:animate-none" />}>
          <g.Rules />
        </Suspense>
      </Sheet>
    </div>
  )
}

function TopBar({ onRules }: { onRules?: () => void }) {
  const btn =
    'flex h-10 items-center gap-1.5 rounded-full px-3 text-[15px] text-fg-muted transition hover:bg-haze/6 hover:text-fg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60'
  return (
    <header className="mx-auto flex w-full max-w-md items-center justify-between px-3 pb-1 pt-[calc(env(safe-area-inset-top)+8px)] sm:max-w-xl lg:max-w-[1040px] lg:px-6 lg:pb-4 lg:pt-4">
      <button onClick={() => navigate('/')} className={btn}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="m15 5-7 7 7 7" />
        </svg>
        Усі ігри
      </button>
      {onRules && (
        <button onClick={onRules} className={btn}>
          Правила
        </button>
      )}
    </header>
  )
}

function HowTo({ game: g, onRules }: { game: GameClient; onRules: () => void }) {
  return (
    <div className="glass rounded-panel p-4 lg:p-5">
      <ol className="space-y-3">
        {g.howTo.map((t, i) => (
          <li key={i} className="flex gap-3 text-[14.5px] leading-snug text-fg/85">
            <span
              className="grid h-6 w-6 shrink-0 place-items-center rounded-full font-display text-[13px] font-black"
              style={{ color: 'var(--color-accent-fg)', background: g.accent }}
            >
              {i + 1}
            </span>
            <span className="pt-0.5">{t}</span>
          </li>
        ))}
      </ol>
      <Button variant="soft" className="mt-4 w-full" onClick={onRules}>
        Повні правила
      </Button>
    </div>
  )
}

/** `undefined` = loading, `null` = never played this game. */
function GameStats({ stats }: { stats: Stats | null | undefined }) {
  if (stats === null || stats?.games_played === 0)
    return (
      <div className="glass rounded-panel px-5 py-5 text-center">
        <div className="font-display text-base font-extrabold text-fg">Ще жодної партії</div>
        <p className="mt-1 text-sm text-fg-muted">Зіграй першу — тут з’являться перемоги, рекорд і середнє місце.</p>
      </div>
    )
  const s = stats
  const winRate = s && s.games_played ? Math.round((s.wins / s.games_played) * 100) : null
  return (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
      <StatCard label="Ігор" value={s?.games_played ?? null} delay={0.02} />
      <StatCard label="Перемог" value={s?.wins ?? null} sub={winRate != null ? `${winRate}% перемог` : undefined} delay={0.06} accent />
      <StatCard label="Рекорд" value={s?.best_score ?? null} delay={0.1} />
      <StatCard label="Сер. місце" value={s?.avg_place ?? null} decimals={1} delay={0.14} />
    </div>
  )
}

/** /play/<unknown> — a game we don't have (typo, or a link from a newer version). */
function UnknownGame({ id }: { id: string }) {
  const reduce = useReducedMotion()
  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <TopBar />
      <div className="mx-auto flex min-h-[calc(100dvh-80px)] max-w-md flex-col items-center justify-center px-5 pb-16 text-center">
        <div className="relative mb-6" style={{ width: 150, height: 110 }} aria-hidden>
          {[0, 1, 2].map((i) => (
            <motion.div
              key={i}
              className="absolute left-1/2 top-0"
              style={{ marginLeft: -30, transformOrigin: '50% 150%' }}
              initial={{ rotate: 0, opacity: 0 }}
              animate={{ rotate: (i - 1) * 15, opacity: i === 1 ? 1 : 0.45, y: i === 1 ? 0 : 6 }}
              transition={{ delay: 0.1 + i * 0.08, type: 'spring', stiffness: 160, damping: 16 }}
            >
              <PlayingCard card={null} faceUp={false} w={60} shadow="lg" />
            </motion.div>
          ))}
          <motion.span
            className="absolute left-1/2 top-9 z-10 grid h-9 w-9 -translate-x-1/2 place-items-center rounded-full bg-night/75 font-display text-xl font-black text-accent-hi ring-1 ring-accent/40"
            animate={reduce ? undefined : { rotate: [0, -8, 8, 0] }}
            transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
          >
            ?
          </motion.span>
        </div>
        <h1 className="font-display text-2xl font-black text-fg">Такої гри немає</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-muted">
          Гри «{id}» у нас (поки що) немає. Можливо, посилання застаріло — обери гру з каталогу.
        </p>
        <Button variant="primary" size="lg" className="mt-6 w-full" onClick={() => navigate('/', true)}>
          До каталогу ігор
        </Button>
      </div>
    </div>
  )
}
