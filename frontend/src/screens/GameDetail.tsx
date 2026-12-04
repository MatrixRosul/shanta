import { motion } from 'motion/react'
import { Suspense, useEffect, useState } from 'react'
import { ApiError, getBackend } from '../api'
import type { GameDetail, GamePlayer } from '../protocol'
import { fmtDuration, fmtScore, fmtWhen } from '../lib/format'
import { Avatar } from '../components/ui/Avatar'
import { avatarKey } from '../lib/avatar'
import { Button } from '../components/ui/Button'
import { CountUp } from '../components/ui/CountUp'
import { PlaceBadge, placeLabel } from '../components/profile'
import { getGameClient } from '../games/registry'
import { navigate } from '../lib/router'
import { PageHeader } from '../components/ui/PageHeader'

const PAGE = 'max-w-2xl px-4 sm:px-6 lg:max-w-3xl lg:px-8'

export function GameDetailScreen({ id }: { id: string }) {
  const [g, setG] = useState<GameDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    setG(null)
    setError(null)
    getBackend()
      .then((b) => b.game(id))
      .then((r) => alive && setG(r))
      .catch((e) => {
        if (!alive || (e instanceof ApiError && e.status === 401)) return
        setError(
          e instanceof ApiError && e.status === 403
            ? 'Ти не грав у цій партії'
            : e instanceof ApiError && e.status === 404
              ? 'Гру не знайдено'
              : e instanceof ApiError
                ? e.message
                : 'Не вдалося завантажити гру',
        )
      })
    return () => {
      alive = false
    }
  }, [id])

  return (
    <div className="felt min-h-dvh-safe overflow-y-auto px-safe">
      <PageHeader
        title={g ? `Партія ${g.code}` : 'Партія'}
        back="/me"
        container={PAGE}
        subtitle={g ? `${getGameClient(g.game_id)?.title ?? g.game_id} · ${fmtWhen(g.finished_at)} · ${fmtDuration(g.started_at, g.finished_at)}` : undefined}
        right={
          g && (
            <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-fg lg:text-[15px]">
              <PlaceBadge place={g.my_place} size={22} />
              {placeLabel(g.my_place)} · {fmtScore(g.my_score)}
            </span>
          )
        }
      />
      <div className={`mx-auto w-full pb-[calc(env(safe-area-inset-bottom)+32px)] pt-2 ${PAGE}`}>
        {error ? (
          <div className="glass mt-6 rounded-panel p-8 text-center">
            <div className="font-display text-lg font-extrabold text-fg">{error}</div>
            <Button className="mt-4" onClick={() => navigate('/me')}>
              До профілю
            </Button>
          </div>
        ) : !g ? (
          <div className="mt-4 space-y-3">
            <div className="glass h-52 animate-pulse rounded-panel motion-reduce:animate-none opacity-60" />
            <div className="glass h-28 animate-pulse rounded-panel motion-reduce:animate-none opacity-60" />
          </div>
        ) : (
          <Detail g={g} />
        )}
      </div>
    </div>
  )
}

function Detail({ g }: { g: GameDetail }) {
  const client = getGameClient(g.game_id)
  return (
    <>
      <Podium players={g.players} />
      {client ? (
        <Suspense fallback={<div className="glass mt-7 h-52 animate-pulse rounded-panel opacity-60 motion-reduce:animate-none" />}>
          <client.HistoryDetail game={g} />
        </Suspense>
      ) : (
        <p className="glass mt-7 rounded-panel p-5 text-center text-sm text-fg-muted">
          Деталі цієї гри покаже новіша версія застосунку — онови сторінку.
        </p>
      )}
    </>
  )
}

/** Final standings: top 3 on a podium (2 · 1 · 3), everybody else listed below. */
function Podium({ players }: { players: GamePlayer[] }) {
  const byPlace = [...players].sort((a, b) => a.place - b.place || a.seat - b.seat)
  const top = byPlace.slice(0, 3)
  const rest = byPlace.slice(3)
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top.length === 2 ? [top[1], top[0]] : top
  const height = (p: GamePlayer) => (p.place === 1 ? 96 : p.place === 2 ? 70 : 52)
  const tint = (p: GamePlayer) => (p.place === 1 ? 'var(--color-accent)' : p.place === 2 ? 'var(--color-ava-2)' : 'var(--color-ava-3)')
  return (
    <div className="glass mt-3 rounded-panel px-3 pb-4 pt-5">
      <div className="flex items-end justify-center gap-2">
        {order.map((p, i) => (
          <motion.div
            key={p.seat}
            className="flex w-[30%] max-w-[150px] flex-col items-center"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + (p.place === 1 ? 0.25 : i * 0.12), type: 'spring', stiffness: 220, damping: 22 }}
          >
            {p.place === 1 && (
              <motion.svg
                width="30"
                height="22"
                viewBox="0 0 30 22"
                className="mb-0.5"
                initial={{ rotate: -20, scale: 0 }}
                animate={{ rotate: -6, scale: 1 }}
                transition={{ delay: 0.6, type: 'spring', stiffness: 400, damping: 14 }}
                aria-hidden
              >
                <path d="M3 19 1.5 5l7.5 6L15 1l6 10 7.5-6L27 19z" fill="var(--color-accent)" stroke="var(--color-ava-fg)" strokeWidth="2" strokeLinejoin="round" />
              </motion.svg>
            )}
            <Avatar id={avatarKey(p)} name={p.name} size={p.place === 1 ? 58 : 46} bot={p.is_bot} />
            <div className={`mt-1.5 max-w-full truncate text-center text-sm font-bold ${p.is_me ? 'text-accent-hi' : 'text-fg'}`}>
              {p.name}
            </div>
            <div className="font-display text-lg font-black tabular text-fg">
              <CountUp value={p.score} delay={0.5} />
            </div>
            <motion.div
              className="mt-1 grid w-full place-items-start justify-center rounded-t-2xl pt-1.5 font-display text-2xl font-black"
              style={{
                background: `linear-gradient(180deg, color-mix(in srgb, ${tint(p)} 55%, transparent), color-mix(in srgb, ${tint(p)} 12%, transparent))`,
                color: 'var(--color-ava-fg)',
              }}
              initial={{ height: 0 }}
              animate={{ height: height(p) }}
              transition={{ delay: 0.2 + i * 0.08, duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
            >
              {p.place}
            </motion.div>
          </motion.div>
        ))}
      </div>
      {rest.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {rest.map((p) => (
            <li key={p.seat} className={`flex items-center gap-3 rounded-2xl px-3 py-2 ${p.is_me ? 'bg-accent/10 ring-1 ring-accent/25' : 'bg-chip'}`}>
              <PlaceBadge place={p.place} size={28} />
              <Avatar id={avatarKey(p)} name={p.name} size={30} bot={p.is_bot} />
              <span className={`min-w-0 flex-1 truncate font-semibold ${p.is_me ? 'text-accent-hi' : 'text-fg'}`}>{p.name}</span>
              <span className="font-display font-black tabular">{fmtScore(p.score)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
