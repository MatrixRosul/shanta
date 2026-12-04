// "Активні ігри": rooms I still have a seat in (GET /api/me/rooms), with one-tap rejoin.
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useState } from 'react'
import { ApiError, getBackend } from '../../api'
import { navigate } from '../../lib/router'
import { saveSession } from '../../lib/session'
import { fmtScore, fmtWhen } from '../../lib/format'
import { useAuth } from '../../store/auth'
import { useGame } from '../../store/game'
import type { ActiveRoom, GameId } from '../../protocol'
import { getGameClient } from '../../games/registry'
import { GameBadge } from '../games/GameBadge'
import { Avatar } from '../ui/Avatar'
import { avatarKey } from '../../lib/avatar'
import { Button } from '../ui/Button'

/**
 * The list, refreshed on mount, window focus, tab becoming visible and once a minute.
 * `null` = first load still pending; errors hide the block (empty list).
 */
export function useActiveRooms(gameId?: GameId) {
  const [rooms, setRooms] = useState<ActiveRoom[] | null>(null)
  const [slow, setSlow] = useState(false) // skeleton only when the first load takes >300 ms

  const refresh = useCallback(async () => {
    try {
      const be = await getBackend()
      const all = await be.myRooms()
      setRooms(gameId ? all.filter((r) => r.game_id === gameId) : all)
    } catch {
      setRooms([]) // 401 is handled by the REST client; anything else → silently hide
    }
  }, [gameId])

  useEffect(() => {
    void refresh()
    const t = setTimeout(() => setSlow(true), 300)
    const onFocus = () => void refresh()
    const onVis = () => document.visibilityState === 'visible' && void refresh()
    const tick = setInterval(() => document.visibilityState === 'visible' && void refresh(), 60_000)
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVis)
    return () => {
      clearTimeout(t)
      clearInterval(tick)
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVis)
    }
  }, [refresh])

  const drop = (code: string) => setRooms((r) => r?.filter((x) => x.code !== code) ?? r)
  return { rooms, loading: rooms === null && slow, drop }
}

function useRejoin(drop: (code: string) => void) {
  const [busy, setBusy] = useState<string | null>(null)
  const toast = useGame((s) => s.toast)
  const rejoin = async (code: string) => {
    setBusy(code)
    try {
      const be = await getBackend()
      const r = await be.joinRoom(code)
      saveSession(r.code, { player_id: r.player_id, token: r.token, name: useAuth.getState().user?.display_name ?? '' })
      navigate(`/r/${r.code}`)
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return
      if (err instanceof ApiError && err.status === 404) {
        drop(code)
        toast('Цієї гри вже немає', 'info')
      } else toast(err instanceof ApiError ? err.message : 'Не вдалося повернутися')
    } finally {
      setBusy(null)
    }
  }
  return { busy, rejoin }
}

const roundWord = (r: ActiveRoom) => getGameClient(r.game_id)?.roundWord ?? 'Раунд'
// A game without rounds (Говно) has no `deal` while playing.
const statusText = (r: ActiveRoom) => (r.status === 'lobby' ? 'Збір гравців' : r.deal ? `${roundWord(r)} ${r.deal.index} з ${r.deal.total}` : 'Йде гра')
const since = (r: ActiveRoom) => fmtWhen(new Date(r.last_activity * 1000).toISOString())

function PlayerStack({ players, size }: { players: ActiveRoom['players']; size: number }) {
  const me = useAuth((s) => s.user?.id)
  return (
    <div className="flex items-center">
      {players.map((p, i) => (
        <div key={i} className="relative" style={{ marginLeft: i ? Math.round(size * 0.12) : 0, zIndex: players.length - i }} title={`${p.name}${p.is_bot ? ' (бот)' : ''}${p.connected ? ' · онлайн' : ''}`}>
          <div className="rounded-full" style={{ boxShadow: '0 0 0 2px var(--color-night)' }}>
            <Avatar id={avatarKey(p)} name={p.name} size={size} bot={p.is_bot} dim={!p.connected && !p.is_bot && p.user_id !== me} />
          </div>
          {p.connected && !p.is_bot && (
            <span className="absolute -bottom-px -right-px rounded-full bg-win" style={{ width: size * 0.3, height: size * 0.3, boxShadow: '0 0 0 2px var(--color-night)' }} />
          )}
        </div>
      ))}
    </div>
  )
}

/** Home: prominent cards above everything else. */
export function ActiveRoomsHero({ grid }: { grid?: boolean } = {}) {
  const { rooms, loading, drop } = useActiveRooms()
  const { busy, rejoin } = useRejoin(drop)
  const hero = rooms?.length === 1 && rooms[0].status === 'playing'
  const reduce = useReducedMotion()

  if (loading) return <div className="glass mb-4 h-[132px] animate-pulse rounded-panel opacity-50 motion-reduce:animate-none" />
  return (
    <AnimatePresence initial={true}>
      {rooms && rooms.length > 0 && (
        <motion.section
          key="active"
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="overflow-visible"
          aria-label="Активні ігри"
        >
          <div className="mb-2 mt-1 flex items-center gap-2 px-1">
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent opacity-60 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-accent" />
            </span>
            <h2 className="font-display text-base font-extrabold text-fg">{hero ? 'Гра чекає на тебе' : 'Активні ігри'}</h2>
          </div>
          <div className={grid && rooms.length > 1 ? 'grid grid-cols-2 gap-3 pb-4' : 'flex flex-col gap-3 pb-4'}>
            {rooms.map((r, i) => (
              <motion.div
                key={r.code}
                layout
                initial={{ opacity: 0, y: 18, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26, delay: 0.08 + i * 0.07 }}
                className={`glass relative rounded-panel p-4 ${hero ? 'border border-accent/45' : ''}`}
                style={hero ? { boxShadow: '0 0 0 1px rgb(255 196 119 / .25), 0 10px 40px -6px rgb(255 196 119 / .45)' } : undefined}
              >
                {hero && (
                  <motion.div
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-panel"
                    style={{ background: 'radial-gradient(120% 90% at 0% 0%, rgb(255 196 119 / .22), transparent 60%)' }}
                    animate={reduce ? undefined : { opacity: [0.6, 1, 0.6] }}
                    transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}
                  />
                )}
                <div className="relative flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                      <span className="font-display text-xl font-black tabular tracking-[0.2em] text-accent-hi">{r.code}</span>
                      <GameBadge id={r.game_id} size="xs" />
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-fg/80">
                      <span className="font-semibold">{statusText(r)}</span>
                      {r.status === 'playing' && r.score != null && (
                        <span className={`whitespace-nowrap rounded-full bg-chip px-2 py-px text-xs font-bold tabular ${r.score < 0 ? 'text-loss' : 'text-fg'}`}>{fmtScore(r.score)} оч.</span>
                      )}
                      {r.online > 0 && (
                        <span className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-fg-muted">
                          <span className="h-1.5 w-1.5 rounded-full bg-win" aria-hidden />
                          {r.online} онлайн
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0 pt-1 text-xs text-fg-muted">{since(r)}</div>
                </div>
                <div className="relative mt-3 flex items-center justify-between gap-3">
                  <div className="min-w-0 overflow-hidden">
                    <PlayerStack players={r.players} size={30} />
                  </div>
                  {/* Secondary on purpose: «Створити гру» stays the one loud CTA on the screen. */}
                  <Button
                    type="button"
                    variant="soft"
                    disabled={busy !== null}
                    onClick={() => void rejoin(r.code)}
                    className="shrink-0 !border-accent/40 !text-accent-hi lg:cursor-pointer"
                  >
                    {busy === r.code ? 'Повертаємось…' : 'Повернутися'}
                  </Button>
                </div>
              </motion.div>
            ))}
          </div>
        </motion.section>
      )}
    </AnimatePresence>
  )
}

/** Profile: compact rows at the top of the games list. */
export function ActiveRoomsCompact({ gameId, title = 'Активні' }: { gameId?: GameId; title?: string } = {}) {
  const { rooms, drop } = useActiveRooms(gameId)
  const { busy, rejoin } = useRejoin(drop)
  if (!rooms || rooms.length === 0) return null
  return (
    <section className="mb-5" aria-label={title}>
      <h2 className="mb-2 px-1 font-display text-base font-extrabold text-fg">{title}</h2>
      <div className="flex flex-col gap-2">
        {rooms.map((r, i) => (
          <motion.button
            key={r.code}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: i * 0.05 }}
            whileTap={{ scale: 0.98 }}
            disabled={busy !== null}
            onClick={() => void rejoin(r.code)}
            className="glass flex w-full items-center gap-3 rounded-[20px] border border-accent/20 p-3 text-left transition hover:border-accent/45"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline gap-2">
                <span className="font-display font-black tabular tracking-[0.15em] text-accent-hi">{r.code}</span>
                {!gameId && <GameBadge id={r.game_id} size="xs" className="self-center" />}
                <span className="truncate text-sm text-fg/80" title={statusText(r)}>
                  {r.status === 'lobby' ? 'Збір гравців' : r.deal ? `${roundWord(r)} ${r.deal.index}/${r.deal.total}` : 'Йде гра'}
                </span>
              </div>
              <div className="mt-1 flex min-w-0 items-center gap-2">
                <PlayerStack players={r.players} size={22} />
                <span className="min-w-0 truncate text-xs text-fg-muted">
                  {r.status === 'playing' && r.score != null && (
                    <b className={`font-bold tabular ${r.score < 0 ? 'text-loss' : 'text-fg'}`}>{fmtScore(r.score)} оч. · </b>
                  )}
                  {since(r)}
                </span>
              </div>
            </div>
            <span className="shrink-0 rounded-full bg-accent px-3 py-2 text-sm font-bold text-accent-fg">{busy === r.code ? '…' : 'Повернутися'}</span>
          </motion.button>
        ))}
      </div>
    </section>
  )
}
