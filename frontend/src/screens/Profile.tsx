import { AnimatePresence, motion } from 'motion/react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, getBackend } from '../api'
import type { GameSummary, Stats } from '../protocol'
import { useAuth } from '../store/auth'
import { useGame } from '../store/game'
import { navigate } from '../lib/router'
import { fmtSince, plural } from '../lib/format'
import { createAndOpenRoom, logout } from '../lib/account'
import { Avatar } from '../components/ui/Avatar'
import { Button } from '../components/ui/Button'
import { GameRow, StatCard } from '../components/profile'
import { ActiveRoomsCompact } from '../components/rooms/ActiveRooms'
import { Sticker } from '../components/stickers'

const PAGE = 10

export function TopBar({ title, back = '/', right }: { title: string; back?: string; right?: ReactNode }) {
  return (
    <div className="sticky top-0 z-30 -mx-4 mb-2 flex items-center gap-2 bg-dusk/80 px-2 pb-2 pt-[calc(env(safe-area-inset-top)+8px)] backdrop-blur-md sm:-mx-6 sm:px-4 lg:-mx-8 lg:px-6">
      <button
        onClick={() => navigate(back)}
        aria-label="Назад"
        className="grid h-11 w-11 place-items-center rounded-full text-fg-muted transition hover:bg-haze/5 hover:text-fg"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 5-7 7 7 7" />
        </svg>
      </button>
      <h1 className="min-w-0 flex-1 truncate font-display text-lg font-extrabold text-fg">{title}</h1>
      {right}
    </div>
  )
}

export function ProfileScreen() {
  const user = useAuth((s) => s.user)
  const setUser = useAuth((s) => s.setUser)
  const toast = useGame((s) => s.toast)
  const [stats, setStats] = useState<Stats | null>(null)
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
        setStats(r.stats)
      })
      .catch((e) => alive && !(e instanceof ApiError && e.status === 401) && toast(e instanceof ApiError ? e.message : 'Не вдалося завантажити профіль'))
    return () => {
      alive = false
    }
  }, [setUser, toast])

  const more = useCallback(async () => {
    if (busy.current) return
    busy.current = true
    setLoading(true)
    setFailed(false)
    try {
      const r = await (await getBackend()).myGames(PAGE, games.length)
      setGames((g) => [...g, ...r.items.filter((x) => !g.some((y) => y.id === x.id))])
      setTotal(r.total)
    } catch {
      setFailed(true)
    } finally {
      busy.current = false
      setLoading(false)
    }
  }, [games.length])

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
  const winRate = stats && stats.games_played ? Math.round((stats.wins / stats.games_played) * 100) : null

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto w-full max-w-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+32px)] sm:px-6 lg:max-w-5xl lg:px-8">
        <TopBar
          title="Профіль"
          right={
            <Button size="sm" variant="ghost" onClick={() => void logout()}>
              Вийти
            </Button>
          }
        />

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
            <div className="mt-0.5 text-xs text-fg/40">З нами з {fmtSince(user.created_at)}</div>
          </div>
        </motion.header>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6 lg:gap-3">
          <StatCard label="Ігор" value={stats?.games_played ?? null} delay={0.02} />
          <StatCard label="Перемог" value={stats?.wins ?? null} sub={winRate != null ? `${winRate}% перемог` : undefined} delay={0.06} accent />
          <StatCard label="Найкращий рахунок" value={stats?.best_score ?? null} delay={0.1} />
          <StatCard label="Середній рахунок" value={stats?.avg_score ?? null} delay={0.14} />
          <StatCard label="Середнє місце" value={stats?.avg_place ?? null} decimals={1} delay={0.18} />
          <motion.button
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.22 }}
            onClick={() => void createAndOpenRoom()}
            className="flex flex-col items-start justify-center rounded-[20px] border border-accent/30 bg-accent/10 px-3.5 py-3 text-left transition hover:bg-accent/15"
          >
            <span className="font-display text-[17px] font-extrabold text-accent">+ Нова гра</span>
            <span className="mt-0.5 text-xs text-fg-muted">Створити кімнату</span>
          </motion.button>
        </div>

        <div className="mt-7">
          <ActiveRoomsCompact />
        </div>

        <div className="mb-3 flex items-baseline justify-between px-1">
          <h2 className="font-display text-xl font-extrabold text-fg">Мої ігри</h2>
          {total != null && total > 0 && <span className="text-sm text-fg/45 tabular">{total} {plural(total, 'гра', 'гри', 'ігор')}</span>}
        </div>

        {total === 0 ? (
          <EmptyGames />
        ) : (
          <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
            {games.map((g, i) => (
              <GameRow key={g.id} g={g} index={i % PAGE} />
            ))}
            {total == null && !failed && [0, 1, 2].map((i) => <div key={i} className="glass h-[132px] animate-pulse rounded-panel opacity-60" />)}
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

function EmptyGames() {
  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="glass flex flex-col items-center rounded-panel px-6 py-8 text-center">
      <motion.div animate={{ rotate: [0, -4, 4, 0] }} transition={{ repeat: Infinity, duration: 2.4, ease: 'easeInOut' }}>
        <Sticker id="hurry" size={120} />
      </motion.div>
      <div className="mt-3 font-display text-lg font-extrabold text-fg">Ще жодної партії</div>
      <p className="mt-1 max-w-xs text-sm text-fg-muted">Зіграй першу гру — вона з’явиться тут разом з усією таблицею очок.</p>
      <Button variant="primary" size="lg" className="mt-5" onClick={() => void createAndOpenRoom()}>
        Створити гру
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
          <div className={`px-1 text-xs ${error ? 'text-loss' : 'text-fg/40'}`}>{error ?? `${draft.trim().length}/24 · Enter — зберегти, Esc — скасувати`}</div>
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
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="shrink-0 text-fg/35 transition group-hover:text-accent">
            <path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z" />
            <path d="m13.5 6.5 4 4" />
          </svg>
        </motion.button>
      )}
    </AnimatePresence>
  )
}
