import { fmtScore } from '../lib/format'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CardCode, LegalPlay, RoomState } from '../protocol'
import { mySeatOf, useGame } from '../store/game'
import { useElementSize, useViewport } from '../lib/hooks'
import { avatarKey } from '../lib/avatar'
import { modeHasBids } from '../lib/cards'
import { navigate } from '../lib/router'
import { computeGeometry, relIndex, useSizes, type Point } from '../components/table/geometry'
import { FirstBadge, Seat } from '../components/table/Seat'
import { Hand, handHeight, type DealTiming } from '../components/table/Hand'
import { Trick } from '../components/table/Trick'
import { DeckTrump } from '../components/table/DeckTrump'
import { DealAnimation, dealDuration, makeDealPlan } from '../components/table/DealAnimation'
import { Roadmap } from '../components/Roadmap'
import { TakenPile } from '../components/table/TakenPile'
import { LastTrickPeek } from '../components/table/LastTrick'
import { Hud } from '../components/table/Hud'
import { BidPanel } from '../components/table/BidPanel'
import { TurnGlow } from '../components/table/TurnGlow'
import { playTick, useTurnAttention, useUrgency } from '../lib/turnAttention'
import { usePrefs } from '../store/prefs'
import { SevenSheet } from '../components/table/SevenSheet'
import { DealResults } from '../components/table/DealResults'
import { ReactionBar, ReactionLayer } from '../components/table/Reactions'
import { RulesContent } from '../components/table/RulesSheet'
import { BidBadge } from '../components/table/BidBadge'
import { TurnRing } from '../components/table/TurnRing'
import { Scoreboard } from '../components/Scoreboard'
import { Sheet } from '../components/ui/Sheet'
import { Button } from '../components/ui/Button'
import { Avatar } from '../components/ui/Avatar'
import { TableSkeleton } from '../components/table/TableSkeleton'

type Panel = null | 'menu' | 'scores' | 'rules' | 'leave'

/** Landscape phones: room for my strip (left) and the reactions button (right) beside the hand. */
const LANDSCAPE_SIDE = 200

export function GameScreen({ room }: { room: RoomState }) {
  const game = room.game!
  const send = useGame((s) => s.send)
  const selected = useGame((s) => s.selected)
  const select = useGame((s) => s.select)
  const playOrigin = useGame((s) => s.playOrigin)
  const setPlayOrigin = useGame((s) => s.setPlayOrigin)
  const dealSeq = useGame((s) => s.dealSeq)
  const dealStartedAt = useGame((s) => s.dealStartedAt)

  const sizes = useSizes(game.seats.length)
  const [tableRef, tsize] = useElementSize<HTMLDivElement>()
  const [handRef, hsize] = useElementSize<HTMLDivElement>()
  const [panel, setPanel] = useState<Panel>(null)
  const [sevenOptions, setSevenOptions] = useState<LegalPlay[] | null>(null)

  const n = game.seats.length
  const mySeat = mySeatOf(room) ?? 0
  const me = game.seats.find((s) => s.seat === mySeat)
  const [bidPanelH, setBidPanelH] = useState(0)
  const seatInset = sizes.compact && !sizes.landscape ? bidPanelH : 0
  const geo = useMemo(
    () => computeGeometry(tsize.width, tsize.height, n, sizes, seatInset),
    [tsize.width, tsize.height, n, sizes, seatInset],
  )
  const rel = useCallback((seat: number) => relIndex(seat, mySeat, n), [mySeat, n])
  const playerBySeat = (seat: number) => room.players.find((p) => p.seat === seat)
  const hasBids = modeHasBids(game.mode)

  // ---- deal animation (only for deals that start while we watch) ----
  const plan = useMemo(
    () => (dealSeq > 0 && Date.now() - dealStartedAt < 900 ? makeDealPlan(dealSeq, n, game.hand_size, game.first_seat) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dealSeq],
  )
  const [doneSeq, setDoneSeq] = useState(0)
  const dealing = plan != null && doneSeq !== plan.seq
  useEffect(() => {
    if (!plan) return
    const t = setTimeout(() => setDoneSeq(plan.seq), dealDuration(plan) * 1000 + 150)
    return () => clearTimeout(t)
  }, [plan])

  const dealTiming: DealTiming = useMemo(() => {
    if (!plan || !dealing) return { active: false, arrival: () => 0, end: 0 }
    const pos = (mySeat - plan.firstSeat + n) % n
    return {
      active: true,
      arrival: (k: number) => (k * n + pos) * plan.stagger + plan.flight * 0.8,
      end: dealDuration(plan),
    }
  }, [plan, dealing, mySeat, n])

  // ---- turn bookkeeping ----
  const myTurn = game.turn_seat === mySeat
  const canPlay = game.phase === 'playing' && myTurn && !!game.legal_plays
  const legal = useMemo(() => new Set((game.legal_plays ?? []).map((p) => p.card)), [game.legal_plays])


  useEffect(() => {
    if (!canPlay) setSevenOptions(null)
  }, [canPlay])

  const toLocal = useCallback(
    (p: Point): Point => {
      const r = tableRef.current?.getBoundingClientRect()
      return r ? { x: p.x - r.left, y: p.y - r.top } : p
    },
    [tableRef],
  )

  function play(card: CardCode, el: HTMLElement | null, rotate: number) {
    const variants = (game.legal_plays ?? []).filter((p) => p.card === card)
    if (variants.length === 0) return
    if (el) {
      const r = el.getBoundingClientRect()
      setPlayOrigin({ card, x: r.left + r.width / 2, y: r.top + r.height / 2, rotate, at: Date.now() })
    }
    if (card === '7S' && variants.length > 1) {
      setSevenOptions(variants)
      return
    }
    commit(variants[0])
  }

  function commit(v: LegalPlay) {
    setSevenOptions(null)
    select(null)
    if (v.card === '7S' || v.seven_mode) {
      send({ type: 'play', card: v.card, seven_mode: v.seven_mode, declared_suit: v.declared_suit })
    } else {
      send({ type: 'play', card: v.card })
    }
  }

  // ---- derived table bits ----
  const totalSeconds = room.config.turn_seconds
  const reduceMotion = useReducedMotion()
  // "Твій хід" attention: only once the deal has landed and I actually have something to do.
  const attn =
    myTurn &&
    !dealing &&
    ((game.phase === 'bidding' && game.allowed_bids != null) || (game.phase === 'playing' && game.legal_plays != null))
  const turnId = useTurnAttention(attn)
  const urgency = useUrgency(attn, game.turn_deadline, totalSeconds)
  const handDown = !attn && !dealing
  const bidGame = dealing && game.allowed_bids ? { ...game, allowed_bids: null } : game
  // Тьомка bidding: the trump card exists but is not revealed yet. (trump_card may be 7♠ with trump = null.)
  const darkHidden = game.hand_hidden && game.trump_card == null
  const dealt = n * game.hand_size
  const allDealt = dealt >= 36
  const stock = Math.max(0, 36 - dealt - (game.trump_card && !allDealt ? 1 : 0))
  const turnName = game.turn_seat != null ? playerBySeat(game.turn_seat)?.name : undefined
  const winnerName = game.trick_winner_seat != null ? playerBySeat(game.trick_winner_seat)?.name : undefined

  let status = ''
  if (dealing) status = 'Роздаємо карти…'
  else if (game.phase === 'bidding') status = myTurn ? 'Твоє замовлення' : `Замовляє ${turnName ?? '…'}`
  else if (game.phase === 'playing')
    status = myTurn ? (selected ? 'Ще раз — зіграти' : 'Твій хід') : `Ходить ${turnName ?? '…'}`
  else if (game.phase === 'trick_complete')
    status = game.trick_winner_seat === mySeat ? 'Твоя взятка!' : `Взятку бере ${winnerName ?? '…'}`
  else if (game.phase === 'deal_complete') status = 'Підсумки роздачі'

  // Screen readers: announce only what matters (my turn, who took the trick), politely.
  const announce = dealing
    ? ''
    : attn
      ? game.phase === 'bidding'
        ? 'Твоє замовлення'
        : 'Твій хід'
      : game.phase === 'trick_complete' || game.phase === 'deal_complete'
        ? status
        : ''

  const ready = tsize.width > 0 && tsize.height > 0
  // Desktop: the stage (HUD, table, my strip, hand) is as wide as the table needs — never narrower than before —
  // so my avatar / reactions button sit by the table instead of the far screen edges.
  const vp = useViewport()
  const stageW = sizes.desktop
    ? Math.round(Math.min(vp.w, Math.max(1100, 2 * (tsize.height * 0.95 + 60 * sizes.ui + 4) + 24)))
    : undefined
  const reactionPos = useCallback(
    (pid: string): Point | null => {
      const p = room.players.find((x) => x.id === pid)
      if (!p) return null
      const r = rel(p.seat)
      return r === 0 ? { x: geo.W / 2 - (sizes.compact ? 110 : 160), y: geo.H + 20 } : geo.seatPos(r)
    },
    [room.players, rel, geo, sizes.compact],
  )

  const reactionBtn = <ReactionBar onReact={(sticker) => send({ type: 'react', sticker })} yieldTo={attn} />
  const myStrip = (
      <div className={`relative z-40 flex items-center gap-2.5 ${sizes.landscape ? 'px-1' : 'px-3 pb-1 pt-1 sm:px-5'}`}>
        <div className="relative">
          <Avatar id={avatarKey(playerBySeat(mySeat), room.me)} name={playerBySeat(mySeat)?.name ?? 'Я'} size={sizes.compact ? 36 : 44} />
          <TurnRing
            size={sizes.compact ? 36 : 44}
            active={myTurn && (game.phase === 'bidding' || game.phase === 'playing')}
            deadline={game.turn_deadline}
            totalSeconds={totalSeconds}
            urgency={attn ? urgency : undefined}
          />
          {game.first_seat === mySeat && <FirstBadge />}
        </div>
        <div className="min-w-0 flex-1">
          <AnimatePresence mode="wait" initial={false}>
            {attn ? (
              <motion.div
                key={`turn-${status}`}
                initial={{ opacity: 0, scale: 0.8 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.14 } }}
                transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                className={`-ml-2 inline-block max-w-full origin-left truncate rounded-full px-2 py-px font-bold text-accent-hi transition-colors ${sizes.landscape ? 'text-[13px]' : 'text-sm'}`}
                style={{ background: urgency === 'calm' ? 'rgb(255 196 119 / .14)' : 'rgb(255 160 90 / .2)' }}
              >
                {status}
              </motion.div>
            ) : (
              <motion.div
                key={status}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.18 }}
                className={`truncate font-semibold ${sizes.landscape ? 'text-[13px]' : 'text-sm'} ${myTurn && game.phase !== 'trick_complete' ? 'text-accent-hi' : 'text-fg/80'}`}
              >
                {status}
              </motion.div>
            )}
          </AnimatePresence>
          <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-muted">
            {me && <BidBadge bid={me.bid} taken={me.taken} hasBids={hasBids} size="md" />}
            <span className="tabular whitespace-nowrap">{fmtScore(me?.score ?? 0)} оч.</span>
          </div>
        </div>
        {me && !sizes.landscape && (
          <LastTrickPeek
            trick={game.my_last_trick}
            disabled={game.phase === 'trick_complete'}
            mySeat={mySeat}
            cardW={Math.round((sizes.trickW * 0.7) / (sizes.desktop ? sizes.ui : 1))}
            who={(seat) => {
              const p = playerBySeat(seat)
              return { id: avatarKey(p, String(seat)), name: p?.name ?? '—', bot: p?.is_bot }
            }}
          >
            <TakenPile inline count={me.taken} w={sizes.compact ? 15 : 18} side="right" seed={room.me} />
          </LastTrickPeek>
        )}
        {!sizes.landscape && reactionBtn}
      </div>
  )

  return (
    <div className="felt fixed inset-0 flex select-none flex-col overflow-hidden px-safe" style={{ touchAction: 'none' }}>
      <TurnGlow active={attn} urgency={urgency} turnId={turnId} />
      <div aria-live="polite" className="sr-only">
        {announce}
      </div>
      <div className="relative mx-auto flex min-h-0 w-full flex-1 flex-col" style={stageW ? { maxWidth: stageW } : undefined}>
      <div className="relative z-30" style={sizes.desktop ? { zoom: sizes.ui } : undefined}>
        <Hud game={game} onMenu={() => setPanel('menu')} onScores={() => setPanel('scores')} darkMultiplier={room.config.dark_multiplier} />
      </div>
      {game.schedule?.length > 0 && (
        <div
          className={`relative z-20 mx-auto w-full px-1 ${sizes.landscape ? 'max-w-[520px]' : sizes.desktop ? 'max-w-[1040px] pt-1' : 'max-w-[720px]'}`}
          style={sizes.desktop && sizes.ui > 1.25 ? { zoom: sizes.ui / 1.25 } : undefined}
        >
          <Roadmap
            schedule={game.schedule}
            current={game.deal_index}
            history={game.history}
            mySeat={mySeat}
            variant={sizes.landscape ? 'compact' : sizes.desktop ? 'stripLg' : 'strip'}
          />
        </div>
      )}

      {/* ---- table ---- */}
      <div ref={tableRef} className="relative min-h-0 flex-1">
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
            <div
              className="absolute"
              style={{
                left: geo.deck.x - sizes.deckW / 2,
                top: geo.deck.y - (sizes.deckW * 1.4) / 2,
                zIndex: 5,
              }}
            >
              <DeckTrump
                w={sizes.deckW}
                mode={game.mode}
                stock={dealing ? 36 : stock}
                trumpCard={game.trump_card}
                trumpHidden={darkHidden}
                shuffledIn={allDealt}
                revealDelay={dealing && plan ? dealDuration(plan) : 0.1}
              />
            </div>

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
                    transition={{ type: 'spring', stiffness: 260, damping: 30 }}
                  >
                    <Seat
                      player={playerBySeat(s.seat)}
                      seat={s}
                      avatar={sizes.avatar}
                      active={game.turn_seat === s.seat && (game.phase === 'bidding' || game.phase === 'playing')}
                      deadline={game.turn_deadline}
                      totalSeconds={totalSeconds}
                      hasBids={hasBids}
                      showCards={!dealing}
                      isFirst={game.first_seat === s.seat}
                      compact={sizes.compact}
                      fan={!sizes.landscape}
                      pileSide={p.x <= geo.center.x + 1 ? 'right' : 'left'}
                      ui={sizes.ui}
                    />
                  </motion.div>
                )
              })}

            <div className="absolute inset-0 z-30">
              <Trick
                trick={game.trick}
                phase={game.phase}
                winnerSeat={game.trick_winner_seat}
                cardW={sizes.trickW}
                rel={rel}
                spot={geo.trickPos}
                seatPos={geo.seatPos}
                toLocal={toLocal}
                playOrigin={playOrigin}
              />
            </div>

            {dealing && plan && (
              <DealAnimation
                plan={plan}
                deck={geo.deck}
                w={sizes.deckW}
                target={(seat) => {
                  const r = rel(seat)
                  return r === 0 ? { x: geo.W / 2, y: geo.H + 60 } : geo.seatPos(r)
                }}
              />
            )}

            <DealResults game={game} players={room.players} me={room.me} />
            <ReactionLayer posOf={reactionPos} center={geo.center} compact={sizes.compact} />
          </>
        )}
        {sizes.desktop ? (
          // Desktop: scale the dock (chips ≈48–55px) without touching its layout.
          <div className="absolute inset-x-0 bottom-0 z-40 h-0" style={{ zoom: Math.min(1.25, Math.max(1.09, sizes.ui * 0.9)) }}>
            <BidPanel game={bidGame} onBid={(value) => send({ type: 'bid', value })} onHeight={setBidPanelH} />
          </div>
        ) : (
          <BidPanel game={bidGame} onBid={(value) => send({ type: 'bid', value })} onHeight={setBidPanelH} dense={sizes.landscape} />
        )}
      </div>

      {!sizes.landscape && (sizes.desktop ? <div style={{ zoom: sizes.ui }}>{myStrip}</div> : myStrip)}

      {/* ---- my hand ---- */}
      <div
        ref={handRef}
        className="relative z-30 pb-[max(env(safe-area-inset-bottom),6px)]"
        style={{ minHeight: handHeight(sizes.handW) }}
      >
        {sizes.landscape && (
          <>
            <div className="absolute bottom-3 left-1 z-40" style={{ width: LANDSCAPE_SIDE - 8 }}>
              {myStrip}
            </div>
            <div className="absolute bottom-3 right-3 z-40">{reactionBtn}</div>
          </>
        )}
        {hsize.width > 0 && (
          <motion.div
            style={sizes.landscape ? { marginLeft: LANDSCAPE_SIDE, marginRight: LANDSCAPE_SIDE } : undefined}
            initial={false}
            animate={{ y: handDown ? 8 : 0, filter: handDown ? 'brightness(0.9) saturate(0.82)' : 'brightness(1) saturate(1)' }}
            transition={reduceMotion ? { duration: 0 } : { type: 'spring', stiffness: 380, damping: 26 }}
          >
          <Hand
            cards={game.hand}
            hidden={game.hand_hidden}
            hiddenCount={me?.card_count || game.hand_size}
            width={sizes.landscape ? Math.max(200, hsize.width - 2 * LANDSCAPE_SIDE) : hsize.width}
            cardW={sizes.handW}
            canPlay={canPlay && !sevenOptions}
            legal={legal}
            selected={selected}
            onSelect={select}
            onPlay={play}
            deal={dealTiming}
          />
          </motion.div>
        )}
      </div>

      </div>

      <SevenSheet options={sevenOptions} onPick={commit} onClose={() => setSevenOptions(null)} />

      <Sheet open={panel === 'menu'} onClose={() => setPanel(null)} title="Меню" narrow>
        <div className="space-y-2">
          <MenuItem onClick={() => setPanel('scores')} title="Таблиця очок" hint="Історія всіх роздач" />
          <MenuItem onClick={() => setPanel('rules')} title="Правила" hint="Коротка шпаргалка" />
          <MenuItem onClick={() => navigate('/me')} title="Мій профіль" hint="Статистика та історія ігор" />
          <MenuItem onClick={() => setPanel('leave')} title="Вийти з гри" hint={`Кімната ${room.code}`} danger />
        </div>
        <TurnPrefs />
      </Sheet>
      <Sheet open={panel === 'scores'} onClose={() => setPanel(null)} title="Таблиця очок" wide>
        <Scoreboard game={game} players={room.players} me={room.me} />
      </Sheet>
      <Sheet open={panel === 'rules'} onClose={() => setPanel(null)} title="Правила" wide>
        <RulesContent />
      </Sheet>
      <Sheet open={panel === 'leave'} onClose={() => setPanel(null)} title="Вийти з гри?">
        <p className="text-sm text-fg-muted">
          {totalSeconds > 0
            ? 'Гра продовжиться без тебе: коли настане твій хід, сервер походить за тебе після таймера.'
            : 'Гра продовжиться без тебе: якщо тебе не буде, через хвилину сервер походить за тебе.'}{' '}
          Повернутися можна за посиланням на кімнату {room.code}.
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

function MenuItem({ title, hint, onClick, danger }: { title: string; hint: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`group flex min-h-14 w-full cursor-pointer items-center justify-between rounded-2xl border px-4 py-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 lg:min-h-16 lg:px-5 ${
        danger ? 'border-loss/20 hover:bg-loss/10' : 'border-line/10 bg-panel hover:border-line/25 hover:bg-chip'
      }`}
    >
      <span>
        <span className={`block font-medium lg:text-[16px] ${danger ? 'text-loss' : ''}`}>{title}</span>
        <span className="block text-xs text-fg-muted lg:text-[13px]">{hint}</span>
      </span>
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="text-fg/30 transition group-hover:translate-x-0.5 group-hover:text-fg/60">
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  )
}

/** «Твій хід» signals: optional soft tick, vibration (phones). Stored on this device. */
function TurnPrefs() {
  const turnSound = usePrefs((s) => s.turnSound)
  const vibration = usePrefs((s) => s.vibration)
  const set = usePrefs((s) => s.set)
  const canVibrate = typeof navigator.vibrate === 'function'
  return (
    <div className="mt-4 rounded-2xl border border-line/10 px-4 py-1">
      <PrefRow
        label="Звук ходу"
        hint="Тихий сигнал, коли твій хід"
        on={turnSound}
        onChange={(v) => {
          set({ turnSound: v })
          if (v) playTick()
        }}
      />
      {canVibrate && <PrefRow label="Вібрація" hint="Коротко, коли твій хід" on={vibration} onChange={(v) => set({ vibration: v })} />}
    </div>
  )
}

function PrefRow({ label, hint, on, onChange }: { label: string; hint: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3 border-b border-line/8 py-2 last:border-b-0">
      <span>
        <span className="block font-medium lg:text-[16px]">{label}</span>
        <span className="block text-xs text-fg-muted lg:text-[13px]">{hint}</span>
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label={label}
        onClick={() => onChange(!on)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${on ? 'bg-accent' : 'bg-haze/12'}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-fg shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
      </button>
    </label>
  )
}
