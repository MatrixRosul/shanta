// DEV-ONLY: a tiny Говно engine for the mock backend (docs/rules/govno.md). Not the source of truth — the server is.
import type { CardCode, PlayerInfo } from '../protocol'
import { RANKS, SUITS, parseCard } from '../lib/cards'
import type { GovnoConfig, GovnoTake, GovnoView, LastTake, MatchKind } from '../games/govno/protocol'

function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

export class GovnoMatch {
  n: number
  decks: CardCode[][]
  pile: CardCode[] = []
  phase: GovnoView['phase'] = 'playing'
  seq = 0
  turn: number | null
  match: MatchKind | null = null
  slaps: number[] = []
  places: (number | null)[]
  nextPlace = 1
  lastTake: LastTake | null = null
  history: GovnoTake[] = []
  deadline: number | null = null
  /** Threw the last card into a match: still in until the take is decided (rules §6). */
  pendingOut: number | null = null
  reactionStartedAt = 0

  constructor(n: number) {
    this.n = n
    const deck = shuffle(SUITS.flatMap((s) => RANKS.map((r) => `${r}${s}`)))
    const each = Math.floor(36 / n)
    this.decks = Array.from({ length: n }, (_, i) => deck.slice(i * each, (i + 1) * each))
    this.places = Array(n).fill(null)
    this.turn = Math.floor(Math.random() * n)
  }

  inGame = (seat: number) => this.places[seat] == null
  get playing() {
    return this.places.map((_, i) => i).filter(this.inGame)
  }

  private nextFrom(seat: number): number | null {
    for (let k = 1; k <= this.n; k++) {
      const s = (seat + k) % this.n
      if (this.inGame(s)) return s
    }
    return null
  }

  private out(seat: number) {
    if (this.places[seat] == null) this.places[seat] = this.nextPlace++
  }

  /** One player left with cards → finished; they take the last place. */
  private checkFinish(): boolean {
    const left = this.playing
    if (left.length > 1) return false
    for (const s of left) this.out(s)
    this.phase = 'finished'
    this.turn = null
    this.deadline = null
    return true
  }

  throw(seat: number) {
    if (this.phase !== 'playing' || this.turn !== seat) throw new Error('Зараз не твій хід')
    const card = this.decks[seat].shift()
    if (!card) throw new Error('У тебе немає карт')
    const prev = this.pile.at(-1)
    this.pile.push(card)
    this.seq++
    if (prev) {
      const a = parseCard(prev)
      const b = parseCard(card)
      const suit = a.suit === b.suit
      const rank = a.rank === b.rank
      if (suit || rank) {
        this.phase = 'reaction'
        this.match = suit && rank ? 'both' : suit ? 'suit' : 'rank'
        this.slaps = []
        this.turn = null
        this.reactionStartedAt = Date.now()
        this.pendingOut = this.decks[seat].length === 0 ? seat : null
        return
      }
    }
    if (this.decks[seat].length === 0) this.out(seat)
    if (this.checkFinish()) return
    this.turn = this.nextFrom(seat)
  }

  slap(seat: number) {
    if (!this.inGame(seat) || this.pile.length === 0) return
    if (this.phase === 'reaction') {
      if (this.slaps.includes(seat)) return
      this.slaps.push(seat)
      this.seq++
      if (this.slaps.length >= this.playing.length) this.take(seat, 'last')
    } else if (this.phase === 'playing') {
      this.take(seat, 'false_slap')
    }
  }

  /** Reaction timed out: everyone who hasn't slapped is "last"; a random one of them takes. */
  timeoutReaction() {
    if (this.phase !== 'reaction') return
    const late = this.playing.filter((s) => !this.slaps.includes(s))
    if (!late.length) return
    this.take(late[Math.floor(Math.random() * late.length)], 'last')
  }

  private take(seat: number, reason: LastTake['reason']) {
    const count = this.pile.length
    this.decks[seat] = shuffle([...this.decks[seat], ...this.pile])
    this.pile = []
    this.seq++
    this.lastTake = { seq: this.seq, seat, count, reason }
    this.history.push({ seat, count, reason })
    if (this.pendingOut != null && this.pendingOut !== seat) this.out(this.pendingOut)
    this.pendingOut = null
    this.slaps = []
    this.match = null
    this.turn = null
    if (this.checkFinish()) return
    this.phase = 'collect'
  }

  /** After ~1.5 s of showing the take: the taker throws next. */
  endCollect() {
    if (this.phase !== 'collect') return
    this.phase = 'playing'
    const s = this.lastTake?.seat ?? 0
    this.turn = this.inGame(s) ? s : this.nextFrom(s)
  }

  scores(): number[] {
    return this.places.map((p) => (p == null ? 0 : this.n - p))
  }

  view(seat: number, players: PlayerInfo[]): GovnoView {
    const finished = this.phase === 'finished'
    return {
      phase: this.phase,
      seq: this.seq,
      turn_seat: this.phase === 'playing' ? this.turn : null,
      turn_deadline: this.deadline,
      pile: [...this.pile],
      match: this.match,
      slaps: [...this.slaps],
      seats: Array.from({ length: this.n }, (_, i) => ({
        seat: i,
        player_id: players.find((p) => p.seat === i)?.id ?? '',
        card_count: this.decks[i].length,
        out: this.places[i] != null,
        place: this.places[i],
      })),
      last_take: this.lastTake ? { ...this.lastTake } : null,
      can_throw: this.phase === 'playing' && this.turn === seat,
      can_slap: this.inGame(seat) && (this.phase === 'playing' || (this.phase === 'reaction' && !this.slaps.includes(seat))),
      scores: finished ? this.scores() : Array(this.n).fill(0),
      places: finished ? this.places.map((p) => p ?? this.n) : null,
    }
  }
}

export const GOVNO_DEFAULT_CONFIG: GovnoConfig = { turn_seconds: 10 }
