// Говно at the table: opponents around with their face-down decks, the pile in the middle, my deck at the bottom.
// Every animation is driven by `seq` / `last_take.seq` changes seen while mounted — a re-render or a reconnect
// shows the current state without replaying anything.
import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useRef, useState, type Ref } from 'react'
import type { GovnoRoom } from './protocol'
import { mySeatOf, useGame } from '../../store/game'
import { useElementSize, useViewport } from '../../lib/hooks'
import { avatarKey } from '../../lib/avatar'
import { avatarColor, plural } from '../../lib/format'
import { navigate } from '../../lib/router'
import { alpha } from '../../lib/theme'
import { computeGeometry, relIndex, useSizes, type Point } from '../../components/table/geometry'
import { TurnGlow } from '../../components/table/TurnGlow'
import { TurnRing } from '../../components/table/TurnRing'
import { TableSkeleton } from '../../components/table/TableSkeleton'
import { ReactionBar, ReactionLayer } from '../../components/table/Reactions'
import { useTurnAttention, useUrgency } from '../../lib/turnAttention'
import { usePrefs } from '../../store/prefs'
import { Avatar } from '../../components/ui/Avatar'
import { Button } from '../../components/ui/Button'
import { Sheet } from '../../components/ui/Sheet'
import { CardBackMark } from '../../components/cards/CardBack'
import { SpecialSeven } from '../../components/cards/CardFace'
import { CountUp } from '../../components/ui/CountUp'
import { GovnoMark } from './Art'
import GovnoRules from './Rules'
import { PlaceBadge, Seat } from './table/Seat'
import { Stack } from './table/Stack'
import { Hands, PILE_SHOWN, PileCards, SweepCards, type HandOnPile, type PileCard } from './table/Pile'

type Panel = null | 'menu' | 'rules' | 'leave'

/** What the table remembers between states to know what just happened. */
interface Track {
  seq: number
  pile: string[]
  gen: number
  /** Who was to throw in the previous state (the thrower of a new pile card). */
  turn: number | null
  /** Pile card key → seat it was thrown from (only cards thrown while we watch). */
  origins: Map<string, number>
  sweep: { seq: number; seat: number; count: number; cards: PileCard[] } | null
}

const pileCards = (pile: string[], gen: number): PileCard[] =>
  pile.map((card, index) => ({ key: `${gen}:${index}`, index, card })).slice(-PILE_SHOWN)

function vibrate(pattern: number | number[]) {
  if (!usePrefs.getState().vibration) return
  try {
    navigator.vibrate?.(pattern)
  } catch {
    /* ignore */
  }
}

export default function GovnoTable({ room }: { room: GovnoRoom }) {
  return (
    // Govno's deck has its own monogram on the backs; the 7♠ is an ordinary card here (no Shanta glow).
    <CardBackMark.Provider value="Г">
      <SpecialSeven.Provider value={false}>
        <TableScreen room={room} />
      </SpecialSeven.Provider>
    </CardBackMark.Provider>
  )
}

function TableScreen({ room }: { room: GovnoRoom }) {
  const game = room.game!
  const send = useGame((s) => s.send)
  const n = game.seats.length
  const mySeat = mySeatOf(room) ?? 0
  const me = game.seats.find((s) => s.seat === mySeat)
  const sizes = useSizes(n)
  const [tableRef, tsize] = useElementSize<HTMLDivElement>()
  const deckRef = useRef<HTMLButtonElement>(null)
  const [panel, setPanel] = useState<Panel>(null)
  const geo = useMemo(() => computeGeometry(tsize.width, tsize.height, n, sizes), [tsize.width, tsize.height, n, sizes])
  const rel = useCallback((seat: number) => relIndex(seat, mySeat, n), [mySeat, n])
  const playerBySeat = (seat: number) => room.players.find((p) => p.seat === seat)
  const nameOf = (seat: number) => (seat === mySeat ? 'Ти' : (playerBySeat(seat)?.name ?? '—'))
  const colorOf = (seat: number) => avatarColor(avatarKey(playerBySeat(seat), game.seats.find((s) => s.seat === seat)?.player_id))

  const pileW = Math.round(Math.max(58, Math.min(sizes.trickW * 1.3, 130)))
  const deckW = Math.round(sizes.desktop ? Math.min(96, sizes.handW * 0.85) : Math.max(58, sizes.handW * 0.86))
  const center: Point = {
    x: geo.center.x,
    y: geo.center.y + (sizes.compact ? 6 : 0),
  }

  /** My deck's centre in table coordinates (it lives below the table, in the bottom bar). */
  const myDeckPoint = (): Point => {
    const d = deckRef.current?.getBoundingClientRect()
    const t = tableRef.current?.getBoundingClientRect()
    if (d && t)
      return {
        x: d.left + d.width / 2 - t.left,
        y: d.top + d.height / 2 - t.top,
      }
    return { x: geo.W / 2, y: geo.H + 90 }
  }
  const seatPoint = (seat: number): Point => (seat === mySeat ? myDeckPoint() : geo.seatPos(rel(seat)))

  // ---- what just happened (derived once per new seq; refs survive re-renders, a remount starts fresh) ----
  const gen = game.last_take?.seq ?? 0
  const track = useRef<Track | null>(null)
  const t = (track.current ??= {
    seq: game.seq,
    pile: game.pile,
    gen,
    turn: game.turn_seat,
    origins: new Map(),
    sweep: null,
  })
  if (t.seq !== game.seq) {
    if (gen !== t.gen) {
      t.origins.clear()
      if (game.last_take) {
        const src = t.pile.length ? t.pile : game.pile
        t.sweep = {
          seq: gen,
          seat: game.last_take.seat,
          count: game.last_take.count,
          cards: pileCards(src, t.gen),
        }
      }
      // A card thrown right after the take (states merged): it came from the taker, who throws next.
      if (game.phase !== 'collect') for (let i = 0; i < game.pile.length; i++) t.origins.set(`${gen}:${i}`, game.last_take?.seat ?? -1)
    } else {
      for (let i = t.pile.length; i < game.pile.length; i++) t.origins.set(`${gen}:${i}`, t.turn ?? -1)
    }
    t.seq = game.seq
    t.pile = game.pile
    t.gen = gen
    t.turn = game.turn_seat ?? (game.phase === 'collect' ? (game.last_take?.seat ?? null) : null)
  }
  const [, rerender] = useState(0)
  const sweepSeq = t.sweep?.seq
  useEffect(() => {
    if (sweepSeq == null) return
    const id = setTimeout(() => {
      if (track.current?.sweep?.seq === sweepSeq) track.current.sweep = null
      rerender((x) => x + 1)
    }, 1700)
    return () => clearTimeout(id)
  }, [sweepSeq])

  // ---- reaction / slaps ----
  const handKey = `${gen}:${game.pile.length}`
  const reactionKey = game.phase === 'reaction' ? handKey : null

  const [mySlap, setMySlap] = useState<{ key: string; at: number } | null>(null)
  useEffect(() => {
    if (!mySlap) return
    const id = setTimeout(() => setMySlap((s) => (s === mySlap ? null : s)), 2000)
    return () => clearTimeout(id)
  }, [mySlap])
  const latest = useRef({ game, handKey, mySlap })
  latest.current = { game, handKey, mySlap }

  const slap = useCallback(() => {
    const { game: g, handKey: k, mySlap: mine } = latest.current
    if (!g.can_slap || g.pile.length === 0 || g.phase === 'collect' || g.phase === 'finished') return
    if (mine?.key === k) return
    const next = { key: k, at: Date.now() }
    latest.current.mySlap = next
    setMySlap(next)
    vibrate(18)
    send({ type: 'slap' })
  }, [send])

  const [thrownAt, setThrownAt] = useState(-1)
  const throwCard = () => {
    if (!game.can_throw || thrownAt === game.seq) return
    setThrownAt(game.seq)
    send({ type: 'throw' })
  }

  // Desktop: Space = hand on the pile (never scrolls / presses a focused button).
  const panelOpen = panel !== null
  useEffect(() => {
    if (panelOpen) return
    const on = (e: KeyboardEvent) => {
      if (e.code !== 'Space' && e.key !== ' ') return
      if (e.target instanceof Element && e.target.closest('input,textarea,[role="dialog"]')) return
      e.preventDefault()
      if (!e.repeat) slap()
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  }, [panelOpen, slap])

  const serverSlaps = game.phase === 'reaction' ? game.slaps : []
  const optimistic = mySlap && mySlap.key === handKey && !serverSlaps.includes(mySeat) && game.phase !== 'collect'
  const slapSeats = optimistic ? [...serverSlaps, mySeat] : serverSlaps
  const iSlapped = slapSeats.includes(mySeat)
  const ready = tsize.width > 0 && tsize.height > 0
  const hands: HandOnPile[] = ready
    ? slapSeats.map((seat, order) => ({
        key: `${handKey}:${seat}`,
        seat,
        color: colorOf(seat),
        from: seatPoint(seat),
        order,
      }))
    : []

  // Every new hand on the pile jolts it (at the moment the hand lands).
  const reduce = useReducedMotion()
  const [pileScope, animatePile] = useAnimate<HTMLDivElement>()
  const handCount = hands.length
  const prevHands = useRef(handCount)
  useEffect(() => {
    if (handCount > prevHands.current && pileScope.current && !reduce)
      animatePile(
        pileScope.current,
        {
          x: [0, -6, 5, -2, 0],
          y: [0, 4, -1, 0, 0],
          scale: [1, 0.97, 1.01, 1, 1],
        },
        { duration: 0.3, delay: 0.12 },
      )
    prevHands.current = handCount
  }, [handCount, animatePile, pileScope, reduce])

  // ---- turn attention ----
  const totalSeconds = room.config.turn_seconds
  const attn = game.phase === 'playing' && game.can_throw
  const turnId = useTurnAttention(attn)
  const urgency = useUrgency(attn, game.turn_deadline, totalSeconds)

  // ---- texts ----
  const take = game.last_take
  const sweep = t.sweep
  const showTake = take && (game.phase === 'collect' || sweep?.seq === take.seq)
  const takeText = take
    ? `${take.reason === 'false_slap' ? `Хибна рука — ${take.seat === mySeat ? 'ти' : nameOf(take.seat)}` : nameOf(take.seat)} ${take.seat === mySeat ? 'забираєш' : 'забирає'} ${take.count} ${plural(take.count, 'карту', 'карти', 'карт')}`
    : ''
  const inGame = game.seats.filter((s) => !s.out).length
  const turnName = game.turn_seat != null ? nameOf(game.turn_seat) : '…'
  const calmStatus = useRef('')
  let status = ''
  if (me?.out) status = `Ти вийшов · ${me.place} місце`
  // A match is never announced: spotting it is the game. Only my own hand on the pile is acknowledged.
  else if (game.phase === 'reaction' && iSlapped) status = 'Є! Чекаємо інших'
  else if (game.phase === 'reaction') status = calmStatus.current
  else if (game.phase === 'collect') status = takeText
  else if (game.phase === 'playing') status = game.can_throw ? 'Твій хід — торкнись колоди' : `Кидає ${turnName}`
  // Outside a reaction remember the line; in one keep showing it (never "my turn" — the deck is locked then).
  if (game.phase !== 'reaction') calmStatus.current = game.phase === 'playing' && game.can_throw ? '' : status
  const hot = attn
  const announce = game.phase === 'reaction' ? '' : game.phase === 'collect' ? takeText : attn ? 'Твій хід' : ''

  const reactionPos = useCallback(
    (pid: string): Point | null => {
      const p = room.players.find((x) => x.id === pid)
      if (!p) return null
      const r = rel(p.seat)
      return r === 0 ? { x: geo.W / 2 - (sizes.compact ? 110 : 160), y: geo.H + 20 } : geo.seatPos(r)
    },
    [room.players, rel, geo, sizes.compact],
  )

  const vp = useViewport()
  const stageW = sizes.desktop ? Math.round(Math.min(vp.w, 1200)) : undefined
  const avatar = sizes.compact ? 36 : Math.round(44 * sizes.ui)
  const pileVisible = game.phase !== 'collect' && game.pile.length > 0
  const pileBelow = center.y + pileW * 0.7 + 14

  return (
    <div className="felt fixed inset-0 flex select-none flex-col overflow-hidden px-safe" style={{ touchAction: 'none' }}>
      <TurnGlow active={attn} urgency={urgency} turnId={turnId} />
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
      <div className="relative mx-auto flex min-h-0 w-full flex-1 flex-col" style={stageW ? { maxWidth: stageW } : undefined}>
        <Hud
          inGame={inGame}
          n={n}
          pile={game.pile.length}
          onMenu={() => setPanel('menu')}
          onRules={() => setPanel('rules')}
          ui={sizes.ui}
        />

        {/* ---- table: only the pile is a slap target (a match is not announced, so a felt-wide target that only
             works in a reaction would let anyone spam-tap the felt without ever risking a false slap) ---- */}
        <div
          ref={tableRef}
          // Own stacking context above my strip (flying cards pass over it) and below the sheets (z-50).
          className="relative isolate z-[45] min-h-0 flex-1"
          onPointerDown={(e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return
            if ((e.target as HTMLElement).closest('[data-pile]')) slap()
          }}
        >
          {!ready && <TableSkeleton />}
          {ready && (
            <>
              <div
                className="table-rim"
                style={{
                  left: geo.center.x - Math.min(geo.W / 2 - 10, geo.rx * 1.02),
                  top: 10,
                  width: Math.min(geo.W - 20, geo.rx * 2.04),
                  height: geo.H - 20,
                }}
              />

              {game.seats
                .filter((s) => s.seat !== mySeat)
                .map((s) => {
                  const p = geo.seatPos(rel(s.seat))
                  return (
                    <motion.div
                      key={s.seat}
                      className="absolute z-20"
                      style={{ x: '-50%', y: '-50%' }}
                      initial={{ opacity: 0, scale: 0.9, left: p.x, top: p.y }}
                      animate={{ opacity: 1, scale: 1, left: p.x, top: p.y }}
                      transition={{
                        type: 'spring',
                        stiffness: 260,
                        damping: 30,
                      }}
                    >
                      <Seat
                        player={playerBySeat(s.seat)}
                        seat={s}
                        avatar={sizes.avatar}
                        active={game.phase === 'playing' && game.turn_seat === s.seat}
                        deadline={game.turn_deadline}
                        totalSeconds={totalSeconds}
                        slapped={serverSlaps.includes(s.seat)}
                        side={p.x <= geo.center.x + 1 ? 'right' : 'left'}
                        compact={sizes.compact}
                        ui={sizes.ui}
                      />
                    </motion.div>
                  )
                })}

              <div className="pointer-events-none absolute inset-0 z-30">
                <div ref={pileScope} className="absolute inset-0">
                  <PileCards
                    cards={pileVisible ? pileCards(game.pile, gen) : []}
                    center={center}
                    w={pileW}
                    originOf={(key) => {
                      const seat = t.origins.get(key)
                      if (seat == null) return null
                      return seat >= 0 ? seatPoint(seat) : { x: center.x, y: -pileW }
                    }}
                  />
                </div>
                {sweep && <SweepCards sweep={{ ...sweep, to: seatPoint(sweep.seat) }} center={center} w={pileW} />}
                <Hands hands={hands} center={center} w={pileW} />
              </div>

              {/* the pile as a button: tap (pointer-down, handled above) or Enter/Space when focused */}
              <button
                type="button"
                data-pile
                aria-label={`Стопка: ${game.pile.length} карт. Вдарити по стопці`}
                disabled={!game.can_slap || game.pile.length === 0}
                onClick={(e) => e.detail === 0 && slap()}
                className="absolute z-40 rounded-[28px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                style={{
                  left: center.x - pileW * 1.05,
                  top: center.y - pileW * 1.0,
                  width: pileW * 2.1,
                  height: pileW * 2.0,
                }}
              />

              {game.pile.length === 0 && game.phase === 'playing' && !sweep && (
                <div
                  className="pointer-events-none absolute grid place-items-center border-2 border-dashed border-line/12 text-center text-[12px] font-semibold text-fg/40"
                  style={{
                    left: center.x - pileW / 2,
                    top: center.y - pileW * 0.7,
                    width: pileW,
                    height: pileW * 1.4,
                    borderRadius: pileW * 0.11,
                  }}
                >
                  стопка
                </div>
              )}

              {/* under the pile: the take caption, or the pile count */}
              <div className="pointer-events-none absolute z-[125] flex justify-center" style={{ left: 0, right: 0, top: pileBelow }}>
                <AnimatePresence mode="popLayout" initial={false}>
                  {showTake ? (
                    <motion.div
                      key={`take-${take.seq}`}
                      initial={{ opacity: 0, y: 8, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{
                        type: 'spring',
                        stiffness: 420,
                        damping: 26,
                      }}
                      className={`max-w-[92%] rounded-full px-3.5 py-1.5 text-center text-sm font-bold shadow-[var(--shadow-panel)] ring-1 sm:text-[15px] ${
                        take.reason === 'false_slap' ? 'bg-loss/15 text-loss ring-loss/35' : 'bg-dusk/85 text-fg ring-line/15'
                      }`}
                    >
                      {takeText}
                    </motion.div>
                  ) : pileVisible && !reactionKey ? (
                    <motion.div
                      key="count"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="rounded-full bg-dusk/70 px-2.5 py-0.5 text-[12px] font-semibold text-fg-muted ring-1 ring-line/10 tabular"
                    >
                      Стопка · {game.pile.length}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>

              <ReactionLayer posOf={reactionPos} center={geo.center} compact={sizes.compact} />
            </>
          )}
        </div>

        {/* ---- me: avatar, status, reactions; then my deck ---- */}
        <div className="relative z-40 flex items-center gap-2.5 px-3 pb-1 pt-1 sm:px-5">
          <div className="relative">
            <Avatar id={avatarKey(playerBySeat(mySeat), room.me)} name={playerBySeat(mySeat)?.name ?? 'Я'} size={avatar} dim={me?.out} />
            <TurnRing
              size={avatar}
              active={attn}
              deadline={game.turn_deadline}
              totalSeconds={totalSeconds}
              urgency={attn ? urgency : undefined}
            />
          </div>
          <div className="min-w-0 flex-1">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={status}
                initial={{ opacity: 0, scale: hot ? 0.85 : 1, y: hot ? 0 : 4 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, transition: { duration: 0.12 } }}
                transition={hot ? { type: 'spring', stiffness: 520, damping: 20 } : { duration: 0.18 }}
                className={`origin-left truncate font-bold ${hot ? 'text-accent-hi' : 'text-fg/85'} ${sizes.desktop ? 'text-base' : 'text-sm'}`}
              >
                {status}
              </motion.div>
            </AnimatePresence>
            <div className="mt-0.5 text-xs text-fg-muted">
              {me?.out
                ? 'Дивишся, хто програє'
                : `${me?.card_count ?? 0} ${plural(me?.card_count ?? 0, 'карта', 'карти', 'карт')} у колоді`}
            </div>
          </div>
          <ReactionBar onReact={(sticker) => send({ type: 'react', sticker })} yieldTo={attn || game.phase === 'reaction'} />
        </div>

        <div className="relative z-30 flex justify-center pb-[max(env(safe-area-inset-bottom),10px)] pt-2">
          {me?.out ? (
            <div className="flex h-[88px] items-center gap-3 rounded-2xl border border-line/10 bg-panel px-5">
              <PlaceBadge place={me.place ?? 1} size={40} />
              <div>
                <div className="font-display text-lg font-black text-fg">{me.place} місце</div>
                <div className="text-xs text-fg-muted">Ти позбувся всіх карт</div>
              </div>
            </div>
          ) : (
            <MyDeck
              ref={deckRef}
              count={me?.card_count ?? 0}
              w={deckW}
              canThrow={game.can_throw && thrownAt !== game.seq}
              urgency={attn ? urgency : 'calm'}
              onThrow={throwCard}
            />
          )}
        </div>
      </div>

      <Sheet open={panel === 'menu'} onClose={() => setPanel(null)} title="Меню" narrow>
        <div className="space-y-2">
          <MenuItem onClick={() => setPanel('rules')} title="Правила" hint="Коротка шпаргалка" />
          <MenuItem onClick={() => navigate('/me')} title="Мій профіль" hint="Статистика та історія ігор" />
          <MenuItem onClick={() => setPanel('leave')} title="Вийти з гри" hint={`Кімната ${room.code}`} danger />
        </div>
        <VibrationPref />
      </Sheet>
      <Sheet open={panel === 'rules'} onClose={() => setPanel(null)} title="Правила" wide>
        <GovnoRules />
      </Sheet>
      <Sheet open={panel === 'leave'} onClose={() => setPanel(null)} title="Вийти з гри?">
        <p className="text-sm text-fg-muted">
          {totalSeconds > 0
            ? 'Гра продовжиться без тебе: у твій хід сервер кине карту за тебе після таймера.'
            : 'Гра продовжиться без тебе: у твій хід сервер кине карту за тебе через хвилину.'}{' '}
          Поки тебе немає, при збігу ти вважаєшся останнім і забираєш стопку. Повернутися можна за посиланням на кімнату {room.code}.
        </p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button onClick={() => setPanel(null)}>Залишитись</Button>
          <Button variant="danger" onClick={() => navigate('/')}>
            Вийти
          </Button>
        </div>
      </Sheet>
    </div>
  )
}

function Hud({
  inGame,
  n,
  pile,
  onMenu,
  onRules,
  ui,
}: {
  inGame: number
  n: number
  pile: number
  onMenu: () => void
  onRules: () => void
  ui: number
}) {
  return (
    <header
      className="relative z-50 flex items-center gap-2 px-2 pt-[calc(env(safe-area-inset-top)+6px)] sm:px-4"
      style={ui > 1 ? { zoom: ui } : undefined}
    >
      <button
        onClick={onMenu}
        aria-label="Меню"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-haze/5 hover:text-fg"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M4 7h16M4 12h16M4 17h10" />
        </svg>
      </button>
      <div className="min-w-0 flex-1 text-center">
        <div className="flex items-center justify-center gap-1.5 font-display text-lg font-extrabold leading-tight text-accent sm:text-xl">
          <GovnoMark size={18} />
          Говно
        </div>
        <div className="mt-0.5 whitespace-nowrap text-[12px] text-fg-muted tabular sm:text-xs">
          У грі {inGame} з {n}
          {pile > 0 && ` · стопка ${pile}`}
        </div>
      </div>
      <button
        onClick={onRules}
        aria-label="Правила"
        className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-fg-muted transition hover:bg-haze/5 hover:text-fg"
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M9.6 9.3a2.5 2.5 0 014.8.9c0 1.7-2.4 2.2-2.4 3.6M12 17.2v.1" />
        </svg>
      </button>
    </header>
  )
}

interface DeckProps {
  count: number
  w: number
  canThrow: boolean
  urgency: 'calm' | 'soon' | 'now'
  onThrow: () => void
  ref: Ref<HTMLButtonElement>
}

/** My face-down deck: lifts and glows when it's my turn; a tap throws the top card. */
function MyDeck({ count, w, canThrow, urgency, onThrow, ref }: DeckProps) {
  const reduce = useReducedMotion()
  const glow = urgency === 'calm' ? alpha('accent', 55) : alpha('warn', 70)
  return (
    <button
      ref={ref}
      type="button"
      onClick={onThrow}
      onKeyDown={(e) => e.key === ' ' && e.preventDefault()}
      onKeyUp={(e) => e.key === ' ' && e.preventDefault()}
      aria-disabled={!canThrow}
      aria-label={canThrow ? `Кинути карту (у колоді ${count})` : `Моя колода: ${count} карт`}
      className="group relative flex items-end gap-3 rounded-2xl px-2 pb-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
      style={{ touchAction: 'manipulation' }}
    >
      <motion.div
        className="relative rounded-[12px]"
        initial={false}
        animate={{ y: canThrow ? -10 : 0, scale: canThrow ? 1.04 : 1 }}
        whileTap={canThrow ? { scale: 0.94, y: -4 } : undefined}
        transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      >
        <AnimatePresence>
          {canThrow && (
            <motion.div
              className="pointer-events-none absolute -inset-3 rounded-[18px]"
              style={{
                background: `radial-gradient(closest-side, ${glow}, transparent)`,
              }}
              initial={{ opacity: 0 }}
              animate={reduce ? { opacity: 0.8 } : { opacity: [0.55, 1, 0.55] }}
              exit={{ opacity: 0 }}
              transition={
                reduce
                  ? { duration: 0.2 }
                  : {
                      duration: urgency === 'calm' ? 1.6 : 0.9,
                      repeat: Infinity,
                      ease: 'easeInOut',
                    }
              }
            />
          )}
        </AnimatePresence>
        <Stack count={count} w={w} chip={false} />
      </motion.div>
      <span className="mb-1 flex min-w-[64px] flex-col items-start text-left">
        <CountUp value={count} from={count} duration={0.6} className="font-display text-3xl font-black leading-none text-fg tabular" />
        <span className={`mt-1 text-xs font-semibold ${canThrow ? 'text-accent-hi' : 'text-fg-muted'}`}>
          {canThrow ? 'кинути' : plural(count, 'карта', 'карти', 'карт')}
        </span>
      </span>
    </button>
  )
}

function MenuItem({ title, hint, onClick, danger }: { title: string; hint: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`group flex min-h-14 w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:min-h-16 lg:px-5 ${
        danger ? 'border-loss/20 hover:bg-loss/10' : 'border-line/10 bg-panel hover:border-line/25 hover:bg-chip'
      }`}
    >
      <span>
        <span className={`block font-medium lg:text-[16px] ${danger ? 'text-loss' : ''}`}>{title}</span>
        <span className="block text-xs text-fg-muted lg:text-[13px]">{hint}</span>
      </span>
      <Chevron />
    </button>
  )
}

const Chevron = () => (
  <svg
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    className="text-fg/30 transition group-hover:translate-x-0.5 group-hover:text-fg/60"
  >
    <path d="M9 6l6 6-6 6" />
  </svg>
)

/** Vibration on a match / my slap / my turn (phones). Stored on this device, shared with other games. */
function VibrationPref() {
  const vibration = usePrefs((s) => s.vibration)
  const set = usePrefs((s) => s.set)
  if (typeof navigator.vibrate !== 'function') return null
  return (
    <label className="mt-4 flex min-h-14 cursor-pointer items-center justify-between gap-3 rounded-2xl border border-line/10 px-4 py-2">
      <span>
        <span className="block font-medium lg:text-[16px]">Вібрація</span>
        <span className="block text-xs text-fg-muted lg:text-[13px]">Коротко на збіг і твій хід</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={vibration}
        aria-label="Вібрація"
        onClick={() => set({ vibration: !vibration })}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${vibration ? 'bg-accent' : 'bg-haze/12'}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-fg shadow transition-all ${vibration ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  )
}
