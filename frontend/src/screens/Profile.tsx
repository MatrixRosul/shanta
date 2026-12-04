import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { PageHeader } from '../components/ui/PageHeader'
import { useCallback, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react'
import { ApiError, getBackend } from '../api'
import type { GameId, GameSummary, Stats } from '../protocol'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { fmtSince, plural } from '../lib/format'
import { createAndOpenRoom, logout } from '../lib/account'
import { navigate } from '../lib/router'
import { GAME_LIST, getGameClient, MULTI_GAME } from '../games/registry'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { GameRow, StatCard } from '../components/profile'
import { ActiveRoomsCompact } from '../components/rooms/ActiveRooms'
import { Sticker } from '../components/stickers'

const PAGE = 10

const COLUMN = 'max-w-2xl px-4 sm:px-6 lg:max-w-5xl lg:px-8'

export function ProfileScreen() {
  const user = useAuth((s) => s.user)
  const setUser = useAuth((s) => s.setUser)
  const toast = useGame((s) => s.toast)
  const [statsAll, setStatsAll] = useState<Stats | null>(null)
  const [byGame, setByGame] = useState<Record<GameId, Stats> | null>(null)
  /** 'all' or a game id: filters the stats and the history list. */
  const [tab, setTab] = useState<'all' | GameId>('all')
  const tabRef = useRef(tab)
  const [games, setGames] = useState<GameSummary[]>([])
  const [total, setTotal] = useState<number | null>(null)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)

  useEffect(() => {
    let alive = true
    getBackend()
      .then((b) => b.me())
      .then((r) => {
        if (!alive) return
        setUser(r.user)
        setStatsAll(r.stats)
        setByGame(r.stats_by_game)
      })
      .catch((e) => alive && !(e instanceof ApiError && e.status === 401) && toast(e instanceof ApiError ? e.message : 'Не вдалося завантажити профіль'))
    return () => {
      alive = false
    }
  }, [setUser, toast])

  const more = useCallback(async () => {
    if (busy.current) return
    const forTab = tabRef.current
    busy.current = true
    setLoading(true)
    setFailed(false)
    try {
      const r = await (await getBackend()).myGames(PAGE, games.length, forTab === 'all' ? undefined : forTab)
      if (forTab !== tabRef.current) return // switched tabs meanwhile: that page is stale
      setGames((g) => [...g, ...r.items.filter((x) => !g.some((y) => y.id === x.id))])
      setTotal(r.total)
    } catch {
      if (forTab === tabRef.current) setFailed(true)
    } finally {
      if (forTab === tabRef.current) {
        busy.current = false
        setLoading(false)
      }
    }
  }, [games.length])

  function selectTab(t: 'all' | GameId) {
    if (t === tab) return
    tabRef.current = t
    busy.current = false
    setTab(t)
    setGames([])
    setTotal(null)
    setFailed(false)
    setLoading(false)
  }

  useEffect(() => {
    if (total == null && !failed) void more()
  }, [total, failed, more])

  // Infinite scroll: load the next page when the sentinel comes into view.
  const sentinel = useRef<HTMLDivElement>(null)
  const hasMore = total != null && games.length < total
  useEffect(() => {
    const el = sentinel.current
    if (!el || !hasMore) return
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && void more(), { rootMargin: '300px' })
    io.observe(el)
    return () => io.disconnect()
  }, [hasMore, more])

  if (!user) return null
  const empty: Stats = { games_played: 0, wins: 0, best_score: null, avg_score: null, avg_place: null }
  const stats = tab === 'all' ? statsAll : byGame ? (byGame[tab] ?? empty) : null
  const tabGame = tab === 'all' ? (MULTI_GAME ? null : GAME_LIST[0]) : getGameClient(tab)
  const newGame = () => (tabGame ? void createAndOpenRoom(tabGame.id) : navigate('/'))
  const winRate = stats && stats.games_played ? Math.round((stats.wins / stats.games_played) * 100) : null

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <PageHeader
        title="Профіль"
        container={COLUMN}
        right={
          <Button size="sm" variant="ghost" onClick={() => void logout()}>
            Вийти
          </Button>
        }
      />
      <div className={`mx-auto w-full pb-[calc(env(safe-area-inset-bottom)+32px)] pt-2 ${COLUMN}`}>

        <motion.header
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          className="flex items-center gap-4 px-1 pb-5 pt-2"
        >
          <Avatar id={user.id} name={user.display_name} size={76} />
          <div className="min-w-0 flex-1">
            <DisplayName
              value={user.display_name}
              onSave={async (n) => {
                const r = await (await getBackend()).updateMe(n)
                setUser(r.user)
              }}
            />
            <div className="mt-0.5 truncate text-sm text-fg-muted">@{user.username}</div>
            <div className="mt-0.5 text-xs text-fg/60">З нами з {fmtSince(user.created_at)}</div>
          </div>
        </motion.header>

        {MULTI_GAME && <GameTabs value={tab} onChange={selectTab} />}

        <div key={tab} className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
          <StatCard label="Ігор" value={stats?.games_played ?? null} delay={0.02} />
          <StatCard label="Перемог" value={stats?.wins ?? null} sub={winRate != null ? `${winRate}% перемог` : undefined} delay={0.06} accent />
          <StatCard label="Рекорд" value={stats?.best_score ?? null} delay={0.1} />
          <StatCard label="Сер. рахунок" value={stats?.avg_score ?? null} delay={0.14} />
          <StatCard label="Сер. місце" value={stats?.avg_place ?? null} decimals={1} delay={0.18} />
          <motion.button
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22 }}
            onClick={newGame}
            className="flex min-h-[92px] flex-col items-start justify-center rounded-[20px] border border-accent/30 bg-accent/10 px-3.5 py-3 text-left transition hover:bg-accent/15"
          >
            <span className="font-display text-[17px] font-extrabold text-accent">+ Нова гра</span>
            <span className="mt-0.5 text-xs text-fg-muted">{tabGame ? (MULTI_GAME ? `Кімната: ${tabGame.title}` : 'Створити кімнату') : 'Обрати гру'}</span>
          </motion.button>
        </div>

        <div className="mt-7">
          <ActiveRoomsCompact />
        </div>

        <div className="mb-3 flex items-baseline justify-between px-1">
          <h2 className="font-display text-xl font-extrabold text-fg">Мої ігри</h2>
          {total != null && total > 0 && <span className="text-sm text-fg/60 tabular">{total} {plural(total, 'гра', 'гри', 'ігор')}</span>}
        </div>

        {total === 0 ? (
          <EmptyGames onNew={newGame} />
        ) : (
          <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
            {games.map((g, i) => (
              <GameRow key={g.id} g={g} index={i % PAGE} />
            ))}
            {total == null && !failed && [0, 1, 2].map((i) => <div key={i} className="glass h-[132px] animate-pulse rounded-panel opacity-60 motion-reduce:animate-none" />)}
          </div>
        )}

        <div ref={sentinel} />
        {(hasMore || failed) && (
          <div className="mt-4 flex justify-center">
            <Button variant="soft" onClick={() => void more()} disabled={loading}>
              {loading ? 'Завантажуємо…' : failed ? 'Спробувати ще раз' : 'Показати ще'}
            </Button>
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyGames({ onNew }: { onNew: () => void }) {
  const reduce = useReducedMotion()
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass flex flex-col items-center rounded-panel px-6 py-8 text-center">
      <motion.div animate={reduce ? undefined : { rotate: [0, -4, 4, 0] }} transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut' }}>
        <Sticker id="hurry" size={120} />
      </motion.div>
      <div className="mt-3 font-display text-lg font-extrabold text-fg">Ще жодної партії</div>
      <p className="mt-1 max-w-xs text-sm text-fg-muted">Зіграй першу гру — вона з’явиться тут разом з усією таблицею очок.</p>
      <Button variant="primary" size="lg" className="mt-5" onClick={onNew}>
        Зіграти
      </Button>
    </motion.div>
  )
}

function DisplayName({ value, onSave }: { value: string; onSave: (v: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const toast = useGame((s) => s.toast)

  useEffect(() => setDraft(value), [value])

  async function submit(e?: FormEvent) {
    e?.preventDefault()
    const n = draft.trim()
    if (!n) return setError('Ім’я не може бути порожнім')
    if (n.length > 24) return setError('Не більше 24 символів')
    if (n === value) return setEditing(false)
    setBusy(true)
    try {
      await onSave(n)
      setEditing(false)
      setError(null)
      toast('Ім’я змінено', 'info')
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Не вдалося зберегти')
    } finally {
      setBusy(false)
    }
  }

  return (
    <AnimatePresence mode="wait" initial={false}>
      {editing ? (
        <motion.form key="edit" onSubmit={submit} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <input
              autoFocus
              value={draft}
              maxLength={24}
              onChange={(e) => {
                setDraft(e.target.value)
                setError(null)
              }}
              onKeyDown={(e) => e.key === 'Escape' && (setDraft(value), setEditing(false), setError(null))}
              aria-label="Ім’я в грі"
              className="h-11 min-w-0 flex-1 rounded-xl border border-accent/40 bg-night/30 px-3 font-display text-lg font-extrabold text-fg outline-none focus:border-accent/70"
            />
            <Button type="submit" size="sm" variant="primary" className="!h-11" disabled={busy}>
              {busy ? '…' : 'OK'}
            </Button>
          </div>
          <div className={`px-1 text-xs ${error ? 'text-loss' : 'text-fg/60'}`}>{error ?? `${draft.trim().length}/24 · Enter — зберегти, Esc — скасувати`}</div>
        </motion.form>
      ) : (
        <motion.button
          key="view"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => setEditing(true)}
          className="group flex max-w-full items-center gap-2 text-left"
          aria-label="Змінити ім’я"
        >
          <span className="truncate font-display text-2xl font-black text-fg">{value}</span>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-fg/50 transition group-hover:text-accent">
            <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="m13.5 6.5 4 4" />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  )
}

/** «Усі ігри» + one tab per game: filters the stats and the history below. */
function GameTabs({ value, onChange }: { value: 'all' | GameId; onChange: (v: 'all' | GameId) => void }) {
  const tabs: { id: 'all' | GameId; label: string; Mark?: ComponentType<{ size: number }> }[] = [
    { id: 'all', label: 'Усі ігри' },
    ...GAME_LIST.map((g) => ({ id: g.id, label: g.title, Mark: g.Mark })),
  ]
  return (
    <div role="tablist" aria-label="Статистика за грою" className="-mx-1 mb-3 flex gap-1.5 overflow-x-auto px-1 pb-1 no-scrollbar">
      {tabs.map((t) => {
        const on = t.id === value
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.id)}
            className={`relative flex h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
              on ? 'text-accent-fg' : 'text-fg/75 hover:bg-haze/6 hover:text-fg'
            }`}
          >
            {on && (
              <motion.span
                layoutId="profile-game-tab"
                className="absolute inset-0 rounded-full bg-accent"
                transition={{ type: 'spring', stiffness: 500, damping: 36 }}
              />
            )}
            {t.Mark && (
              <span className="relative">
                <t.Mark size={18} />
              </span>
            )}
            <span className="relative">{t.label}</span>
          </button>
        )
      })}
    </div>
  )
}
