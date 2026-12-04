// DEV-ONLY: a small in-browser Shanta engine used by `?mock=1`. Not shipped in production builds.
// Implements enough of docs/rules/shanta.md to play full games against bots.
import type { CardCode, PlayerInfo, RoomState, Suit } from '../protocol'
import type { GameView, HistoryEntry, LegalPlay, MatchConfig, ModeType, Phase, SevenMode, ShantaRoom, TrickEntry } from '../games/shanta/protocol'
import { ALL_MODES } from '../games/shanta/protocol'

const RANKS = ['6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A']
const SUITS: Suit[] = ['H', 'D', 'C', 'S']
const rankOf = (c: CardCode) => RANKS.indexOf(c.slice(0, -1))
const suitOf = (c: CardCode) => c.slice(-1) as Suit
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 }

export const DEFAULT_CONFIG: MatchConfig = {
  modes: [...ALL_MODES],
  max_deal_repeats: 'per_player',
  extra_mode_deals: 'per_player',
  dark_multiplier: 2,
  turn_seconds: 45,
}

function shuffle<T>(a: T[]): T[] {
  const r = [...a]
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[r[i], r[j]] = [r[j], r[i]]
  }
  return r
}

export const sortHand = (h: CardCode[]) =>
  [...h].sort((a, b) => SUIT_ORDER[suitOf(a)] - SUIT_ORDER[suitOf(b)] || rankOf(a) - rankOf(b))

type Play = TrickEntry

export class MockMatch {
  n: number
  cfg: MatchConfig
  schedule: { mode: ModeType; size: number }[] = []
  dealIndex = 0
  phase: Phase = 'bidding'
  firstSeat = 0
  hands: CardCode[][] = []
  bids: (number | null)[] = []
  taken: number[] = []
  scores: number[] = []
  trump: Suit | null = null
  trumpCard: CardCode | null = null
  turn: number | null = null
  deadline: number | null = null
  trick: Play[] = []
  trickWinner: number | null = null
  /** seat → that seat's most recent taken trick in the current deal (§6.1.6). */
  lastTaken = new Map<number, Play[]>()
  history: HistoryEntry[] = []
  winners: number[] | null = null
  revealed = true

  constructor(n: number, cfg: MatchConfig) {
    this.n = n
    this.cfg = cfg
    const x = cfg.max_cards ? Math.min(Math.floor(36 / n), cfg.max_cards) : Math.floor(36 / n)
    for (const m of cfg.modes) {
      if (m === 'standard') {
        for (let s = 1; s < x; s++) this.schedule.push({ mode: m, size: s })
        const reps = cfg.max_deal_repeats === 'per_player' ? n : 1
        for (let i = 0; i < reps; i++) this.schedule.push({ mode: m, size: x })
        for (let s = x - 1; s >= 1; s--) this.schedule.push({ mode: m, size: s })
      } else {
        for (let i = 0, k = cfg.extra_mode_deals === 'per_player' ? n : cfg.extra_mode_deals; i < k; i++) this.schedule.push({ mode: m, size: x })
      }
    }
    this.scores = Array(n).fill(0)
    this.startDeal(0)
  }

  get spec() {
    return this.schedule[this.dealIndex]
  }

  startDeal(i: number, firstSeat = i % this.n) {
    this.dealIndex = i
    this.firstSeat = firstSeat
    const { mode, size } = this.spec
    let deck = shuffle(RANKS.flatMap((r) => SUITS.map((s) => r + s)))
    this.hands = Array.from({ length: this.n }, () => [])
    this.trump = null
    this.trumpCard = null
    const all = size * this.n === 36
    if (all && mode !== 'no_trump') {
      this.trumpCard = deck[deck.length - 1]
      this.trump = this.trumpCard === '7S' ? null : suitOf(this.trumpCard) // 7♠ as trump card → no trump
      deck = shuffle(deck) // shown, then shuffled back in: its holder stays secret
    }
    for (let k = 0; k < size * this.n; k++) this.hands[(firstSeat + k) % this.n].push(deck[k])
    if (!all && mode !== 'no_trump') {
      this.trumpCard = deck[size * this.n]
      this.trump = this.trumpCard === '7S' ? null : suitOf(this.trumpCard) // 7♠ as trump card → no trump
    }
    this.hands = this.hands.map(sortHand)
    this.bids = Array(this.n).fill(null)
    this.taken = Array(this.n).fill(0)
    this.trick = []
    this.trickWinner = null
    this.lastTaken = new Map()
    this.revealed = mode !== 'dark'
    this.phase = mode === 'plus' || mode === 'minus' ? 'playing' : 'bidding'
    this.turn = firstSeat
  }

  allowedBids(seat: number): number[] | null {
    if (this.phase !== 'bidding' || this.turn !== seat) return null
    const size = this.spec.size
    const all = Array.from({ length: size + 1 }, (_, i) => i)
    const others = this.bids.filter((b) => b != null).length
    if (others === this.n - 1) {
      const sum = this.bids.reduce<number>((a, b) => a + (b ?? 0), 0)
      return all.filter((v) => v + sum !== size)
    }
    return all
  }

  bid(seat: number, v: number) {
    const ok = this.allowedBids(seat)
    if (!ok || !ok.includes(v)) throw new Error('Таке замовлення неможливе')
    this.bids[seat] = v
    if (this.bids.every((b) => b != null)) {
      this.phase = 'playing'
      this.revealed = true
      this.turn = this.firstSeat
    } else this.turn = (seat + 1) % this.n
  }

  legalPlays(seat: number): LegalPlay[] | null {
    if (this.phase !== 'playing' || this.turn !== seat) return null
    const hand = this.hands[seat]
    const out: LegalPlay[] = []
    const seven = hand.includes('7S')
    const regular = hand.filter((c) => c !== '7S')
    if (this.trick.length === 0) {
      for (const c of regular) out.push({ card: c, seven_mode: null, declared_suit: null })
      if (seven) {
        if (this.trump) out.push({ card: '7S', seven_mode: 'lead_high_trump', declared_suit: null })
        for (const s of SUITS) out.push({ card: '7S', seven_mode: 'lead_high_suit', declared_suit: s })
        for (const s of SUITS) out.push({ card: '7S', seven_mode: 'lead_low_suit', declared_suit: s })
      }
      return out
    }
    const lead = this.trick[0]
    let pool = regular
    if (lead.card === '7S' && lead.seven_mode) {
      const target = lead.seven_mode === 'lead_high_trump' ? this.trump : lead.declared_suit
      const ofSuit = regular.filter((c) => suitOf(c) === target)
      if (ofSuit.length) {
        const sorted = ofSuit.sort((a, b) => rankOf(a) - rankOf(b))
        pool = lead.seven_mode === 'lead_low_suit' ? [sorted[0]] : [sorted[sorted.length - 1]]
      }
    } else {
      const ofSuit = regular.filter((c) => suitOf(c) === suitOf(lead.card))
      if (ofSuit.length) pool = ofSuit
    }
    for (const c of pool) out.push({ card: c, seven_mode: null, declared_suit: null })
    if (seven) {
      out.push({ card: '7S', seven_mode: 'take', declared_suit: null })
      out.push({ card: '7S', seven_mode: 'dump', declared_suit: null })
    }
    return out
  }

  play(seat: number, card: CardCode, mode: SevenMode | null, suit: Suit | null): boolean {
    const legal = this.legalPlays(seat)
    const ok = legal?.find((p) => p.card === card && (card !== '7S' || (p.seven_mode === mode && p.declared_suit === suit)))
    if (!ok) throw new Error('Цю карту зараз не можна зіграти')
    this.hands[seat] = this.hands[seat].filter((c) => c !== card)
    this.trick.push({ seat, card, seven_mode: ok.seven_mode, declared_suit: ok.declared_suit })
    if (this.trick.length < this.n) {
      this.turn = (seat + 1) % this.n
      return false
    }
    this.trickWinner = this.winner()
    this.taken[this.trickWinner]++
    this.phase = 'trick_complete'
    this.turn = null
    return true
  }

  winner(): number {
    const t = this.trick
    const lead = t[0]
    for (const p of t) {
      if (p.card === '7S' && (p.seven_mode === 'take' || p.seven_mode === 'lead_high_trump' || p.seven_mode === 'lead_high_suit'))
        return p.seat
    }
    const leadSuit = lead.card === '7S' ? (lead.declared_suit as Suit) : suitOf(lead.card)
    const eff = (p: Play) => (p.card === '7S' ? (p.seven_mode === 'dump' ? leadSuit : (p.declared_suit as Suit)) : suitOf(p.card))
    const rank = (p: Play) => (p.card === '7S' ? -1 : rankOf(p.card))
    const pick = (suit: Suit) => {
      const c = t.filter((p) => eff(p) === suit)
      return c.length ? c.reduce((a, b) => (rank(b) > rank(a) ? b : a)).seat : null
    }
    return (this.trump && pick(this.trump)) ?? pick(leadSuit) ?? lead.seat
  }

  /** After trick_complete: clear the trick, maybe finish the deal. */
  advance() {
    if (this.phase === 'trick_complete') {
      const w = this.trickWinner!
      this.lastTaken.set(w, this.trick)
      this.trick = []
      this.trickWinner = null
      if (this.hands.every((h) => h.length === 0)) this.finishDeal()
      else {
        this.phase = 'playing'
        this.turn = w
      }
    } else if (this.phase === 'deal_complete') {
      if (this.dealIndex + 1 >= this.schedule.length) {
        this.phase = 'finished'
        const top = Math.max(...this.scores)
        this.winners = this.scores.map((s, i) => (s === top ? i : -1)).filter((i) => i >= 0)
      } else this.startDeal(this.dealIndex + 1, (this.firstSeat + 1) % this.n)
    }
  }

  points(seat: number): number {
    const { mode } = this.spec
    const t = this.taken[seat]
    if (mode === 'plus') return t > 0 ? 10 * t : -50
    if (mode === 'minus') return t > 0 ? -10 * t : 50
    const b = this.bids[seat] ?? 0
    let p = b === 0 && t === 0 ? 5 : b === t ? 10 * b : t < b ? -10 * (b - t) : t
    if (mode === 'dark') p *= this.cfg.dark_multiplier
    return p
  }

  finishDeal() {
    const results = Array.from({ length: this.n }, (_, s) => {
      const pts = this.points(s)
      this.scores[s] += pts
      return { seat: s, bid: this.bids[s], taken: this.taken[s], points: pts, total: this.scores[s] }
    })
    this.history.push({
      deal_index: this.dealIndex,
      mode: this.spec.mode,
      hand_size: this.spec.size,
      trump: this.trump,
      results,
    })
    this.phase = 'deal_complete'
    this.turn = null
  }

  view(seat: number, players: PlayerInfo[]): GameView {
    const hidden = !this.revealed
    return {
      phase: this.phase,
      deal_index: this.dealIndex,
      deals_total: this.schedule.length,
      schedule: this.schedule.map((d) => ({ mode: d.mode, hand_size: d.size })),
      mode: this.spec.mode,
      hand_size: this.spec.size,
      first_seat: this.firstSeat,
      trump: hidden ? null : this.trump,
      trump_card: hidden ? null : this.trumpCard,
      turn_seat: this.turn,
      turn_deadline: this.deadline,
      hand: hidden ? [] : this.hands[seat],
      hand_hidden: hidden,
      seats: players.map((p) => ({
        seat: p.seat,
        player_id: p.id,
        bid: this.bids[p.seat],
        taken: this.taken[p.seat],
        card_count: this.hands[p.seat].length,
        score: this.scores[p.seat],
      })),
      trick: this.trick,
      my_last_trick: this.lastTaken.get(seat) ?? null,
      trick_winner_seat: this.trickWinner,
      allowed_bids: this.allowedBids(seat),
      legal_plays: this.legalPlays(seat),
      history: this.history,
      winners: this.winners,
    }
  }
}

export function roomState(
  code: string,
  me: string,
  hostId: string,
  status: RoomState['status'],
  config: MatchConfig,
  players: PlayerInfo[],
  match: MockMatch | null,
): ShantaRoom {
  const seat = players.find((p) => p.id === me)?.seat ?? 0
  return { code, game_id: 'shanta', me, host_id: hostId, status, config, players, game: match ? match.view(seat, players) : null }
}
