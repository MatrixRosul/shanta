import { motion } from 'motion/react'
import { useEffect, useState, type FormEvent } from 'react'
import { getBackend, ApiError } from '../api'
import { navigate } from '../lib/router'
import { useViewport } from '../lib/hooks'
import { saveSession } from '../lib/session'
import { useAuth } from '../store/auth'
import { fmtScore, fmtWhen } from '../lib/format'
import type { GameSummary } from '../protocol'
import { Avatar } from '../components/ui/Avatar'
import { PlaceBadge } from '../components/profile'
import { Button } from '../components/ui/Button'
import { ComingSoonTile, GameTile } from '../components/games/GameTile'
import { GameBadge, GameSummaryChips } from '../components/games/GameBadge'
import { useCatalog } from '../games/registry'
import { MOCK_ENABLED } from '../api/config'
import { ActiveRoomsHero } from '../components/rooms/ActiveRooms'

export function Home() {
  const user = useAuth((s) => s.user)
  const [games, setGames] = useState<GameSummary[] | null>(null)
  const { games: catalog } = useCatalog()
  const desktop = useViewport().w >= 1024

  useEffect(() => {
    let alive = true
    getBackend()
      .then((b) => b.myGames(3, 0))
      .then((r) => alive && setGames(r.items))
      .catch(() => alive && setGames([]))
    return () => {
      alive = false
    }
  }, [])

  if (!user) return null
  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <div className="mx-auto flex min-h-dvh-safe w-full max-w-md flex-col px-5 pb-[calc(env(safe-area-inset-bottom)+24px)] pt-[calc(env(safe-area-inset-top)+12px)] sm:max-w-xl lg:max-w-[960px] lg:px-8 lg:pt-6">
        <header className="mb-4 mt-1 flex items-center justify-between gap-3 lg:mb-6">
          <motion.h1
            id="catalog-h"
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            className="pl-1 font-display text-[32px] font-black leading-none text-fg lg:text-[40px]"
          >
            Лобі
          </motion.h1>
          <motion.button
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            onClick={() => navigate('/me')}
            className="-mr-2 flex min-w-0 items-center gap-3 rounded-full p-2 text-left transition hover:bg-haze/5 lg:pr-3"
            aria-label="Мій профіль"
          >
            <Avatar id={user.id} name={user.display_name} size={44} />
            <div className="hidden min-w-0 sm:block">
              <div className="text-xs text-fg-muted">Привіт,</div>
              <div className="truncate font-display text-lg font-extrabold leading-tight text-fg">{user.display_name}</div>
            </div>
            <span className="flex items-center gap-1 rounded-full bg-chip px-3 py-1.5 text-sm font-semibold text-fg/80">
              Профіль
              <svg
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="m9 6 6 6-6 6" />
              </svg>
            </span>
          </motion.button>
        </header>

        {/* Joining by code is the most common way in (a friend sends it): always in view, no scrolling. */}
        <JoinByCode />

        <section aria-labelledby="catalog-h">
          <div className="grid gap-3 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:gap-4">
            {catalog.map((e, i) => (
              <GameTile key={e.client.id} entry={e} index={i} wide={desktop} />
            ))}
            <ComingSoonTile index={catalog.length} wide={desktop} />
          </div>
        </section>

        {/* Games to resume, then history. */}
        <div className="mt-6">
          <ActiveRoomsHero grid={desktop} />
        </div>
        <RecentGames games={games} />

        {MOCK_ENABLED && (
          <p className="mt-4 text-center text-xs text-accent/60">
            Mock-режим: локальна гра без сервера. Сцени: <code>/r/ABCD?mock=1&amp;scene=bidding</code>
          </p>
        )}
      </div>
    </div>
  )
}

/** Room codes are global: a code opens the room of whatever game it plays. */
function JoinByCode() {
  const user = useAuth((s) => s.user)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [joinErr, setJoinErr] = useState<string | null>(null)

  async function join(e?: FormEvent) {
    e?.preventDefault()
    const c = code.trim().toUpperCase()
    if (c.length < 4) return setJoinErr('Код — щонайменше 4 символи')
    setBusy(true)
    setJoinErr(null)
    try {
      const be = await getBackend()
      const r = await be.joinRoom(c)
      saveSession(r.code, {
        player_id: r.player_id,
        token: r.token,
        name: user?.display_name ?? '',
      })
      navigate(`/r/${r.code}`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      setJoinErr(
        err instanceof ApiError && err.status === 404
          ? 'Кімнату з таким кодом не знайдено — перевір код'
          : err instanceof ApiError && err.status === 0
            ? 'Немає зв’язку з сервером'
            : err instanceof ApiError
              ? err.message
              : 'Не вдалося приєднатися',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <motion.form
      onSubmit={join}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: 0.06, duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
      className="glass mb-4 rounded-panel p-2.5 sm:p-3 lg:mb-6 lg:flex lg:items-center lg:gap-5 lg:px-6 lg:py-3.5"
    >
      <div className="hidden lg:block lg:w-[240px] lg:shrink-0">
        <div className="font-display text-base font-extrabold text-fg lg:text-[17px]">Маєш код кімнати?</div>
        <div className="text-[13px] text-fg-muted">Друзі вже грають — приєднуйся до них</div>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex gap-2">
          <input
            value={code}
            onChange={(e) => {
              setCode(
                e.target.value
                  .replace(/[^a-zA-Z0-9]/g, '')
                  .toUpperCase()
                  .slice(0, 8),
              )
              setJoinErr(null)
            }}
            placeholder="Код кімнати"
            aria-label="Код кімнати"
            aria-invalid={!!joinErr}
            aria-describedby="join-msg"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            className={`h-12 min-w-0 flex-1 rounded-2xl border bg-night/30 px-4 text-center font-display font-black tabular text-xl tracking-[0.35em] text-accent-hi placeholder:font-semibold placeholder:text-base placeholder:tracking-normal placeholder:text-fg/40 outline-none transition ${joinErr ? 'border-loss/55 focus:border-loss/70' : 'border-line/15 focus:border-accent/50'}`}
          />
          <Button type="submit" size="lg" disabled={busy || code.trim().length < 4} className="!h-12 shrink-0 !px-4 lg:cursor-pointer">
            {busy ? 'Шукаємо…' : 'Приєднатися'}
          </Button>
        </div>
        <div id="join-msg" role="status" aria-live="polite">
          {(joinErr || (code.length > 0 && code.length < 4)) && (
            <p className={`mt-2 px-1 text-center text-[13px] ${joinErr ? 'text-loss' : 'text-fg/60'}`}>
              {joinErr ?? 'Код кімнати — 5 символів'}
            </p>
          )}
        </div>
      </div>
    </motion.form>
  )
}

function RecentGames({ games }: { games: GameSummary[] | null }) {
  if (games && games.length === 0) return null
  return (
    <section className="mt-2 lg:mt-6">
      <div className="mb-2 flex items-baseline justify-between px-1">
        <h2 className="font-display text-base font-extrabold text-fg lg:text-lg">Останні ігри</h2>
        <button onClick={() => navigate('/me')} className="text-sm font-semibold text-accent-hi hover:underline">
          Усі ігри →
        </button>
      </div>
      <div className="-mx-5 flex snap-x gap-2.5 overflow-x-auto px-5 pb-1 no-scrollbar">
        {(games ?? [null, null, null]).map((g, i) =>
          g ? (
            <motion.button
              key={g.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.3 + i * 0.06 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => navigate(`/games/${encodeURIComponent(g.id)}`)}
              className="glass flex w-[188px] shrink-0 snap-start flex-col gap-2.5 rounded-[20px] p-3 text-left"
            >
              <div className="flex items-center gap-2">
                <PlaceBadge place={g.my_place} size={30} />
                <div className="min-w-0">
                  <div className={`font-display text-lg font-black leading-none tabular ${g.my_score < 0 ? 'text-loss' : 'text-fg'}`}>
                    {fmtScore(g.my_score)}
                  </div>
                  <div className="mt-0.5 truncate text-xs text-fg-muted">{fmtWhen(g.finished_at)}</div>
                </div>
              </div>
              <div className="flex min-w-0 flex-col items-start gap-1.5">
                <GameBadge id={g.game_id} size="xs" />
                <GameSummaryChips game={g} size={12} />
              </div>
            </motion.button>
          ) : (
            <div
              key={i}
              className="glass h-[124px] w-[188px] shrink-0 animate-pulse rounded-[20px] opacity-50 motion-reduce:animate-none"
            />
          ),
        )}
      </div>
    </section>
  )
}
