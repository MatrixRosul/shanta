"""Card counting and probabilities from what one seat legitimately knows.

Only public information is used: `match.deal_plays` (every card shown on the table, by whom),
the visible trump card (and the §3 rules on where it lies), bids, taken, public card counts and
the seat's own hand. Other hands and the undealt deck are never read.

Model of the hidden cards
-------------------------
"Unseen" cards are spread over *locations*: every opponent (exactly `len(hand)` cards each), the
undealt rest of the deck, and — in dark bidding, when my own hand is hidden — me. Each opponent
has a set of cards it provably does not hold (failed to follow a suit ⇒ void; under 7♠
«старша/найнижча» it had to play its highest/lowest of the suit ⇒ no higher/lower card).

* `hold_probs()` — P(location holds card), from iterative proportional fitting of the
  cards×locations matrix (rows sum to 1, columns to the hand counts, zero where forbidden);
  exact when there are no constraints.
* `p_none(o, mask)` — P(opponent o holds none of `mask`): hypergeometric over the cards o may
  hold (exact when o is the only constrained location).
* `p_win(play)` — P(my play wins the trick if played now), assuming every opponent still to act
  beats me whenever able (7♠ «забрати» included); per-opponent independence.
* `p_trumped(suit)` — P(someone can ruff if this suit is led).
* `sample_hands(rng)` — a full consistent assignment of unseen cards (for determinized search).

Card sets are 36-bit ints (bit i = DECK[i]).
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from functools import lru_cache
from math import comb

import numpy as np

from engine.cards import Card, Rank, Suit, full_deck
from games.shanta.match import ModeType, Phase, ShantaMatch
from games.shanta.trick import SEVEN_OF_SPADES, Play, SevenMode, requirement, trick_winner

SUITS: list[Suit] = list(Suit)  # H, D, C, S
SUIT_INDEX = {s: i for i, s in enumerate(SUITS)}
RANKS: list[Rank] = list(Rank)
DECK: list[Card] = full_deck()  # suit-major: index = suit*9 + (rank-6)
CARD_INDEX = {c: i for i, c in enumerate(DECK)}
SEVEN_IDX = CARD_INDEX[SEVEN_OF_SPADES]
SEVEN_BIT = 1 << SEVEN_IDX
FULL = (1 << 36) - 1
# suit masks WITHOUT 7♠ (7♠ is a joker, never "a spade" for following)
SUIT_MASK = [sum(1 << (si * 9 + r) for r in range(9)) & ~SEVEN_BIT for si in range(4)]
# same-suit cards above / below a given rank (5 = the 7♠ "lowest" pseudo-rank)
_ABOVE = {(si, rank): sum(1 << (si * 9 + r - 6) for r in range(rank + 1, 15) if r >= 6) & SUIT_MASK[si]
          for si in range(4) for rank in range(5, 15)}
_BELOW = {(si, rank): sum(1 << (si * 9 + r - 6) for r in range(6, rank)) & SUIT_MASK[si]
          for si in range(4) for rank in range(5, 15)}

_SHIFTS = np.arange(36, dtype=np.uint64)


def bitvec(mask: int) -> np.ndarray:
    """36-bit mask -> float64 vector of its bits."""
    return ((np.uint64(mask) >> _SHIFTS) & np.uint64(1)).astype(np.float64)


def bitidx(mask: int) -> np.ndarray:
    return np.flatnonzero((np.uint64(mask) >> _SHIFTS) & np.uint64(1))


_WINNING_SEVEN = (SevenMode.TAKE, SevenMode.LEAD_HIGH_TRUMP, SevenMode.LEAD_HIGH_SUIT)


def card_index(card: Card) -> int:
    return CARD_INDEX[card]


def mask_of(cards) -> int:
    m = 0
    for c in cards:
        m |= 1 << CARD_INDEX[c]
    return m


def cards_of(mask: int) -> list[Card]:
    out = []
    while mask:
        low = mask & -mask
        out.append(DECK[low.bit_length() - 1])
        mask ^= low
    return out


@lru_cache(maxsize=None)
def hyper_none(pool: int, k: int, draw: int) -> float:
    """P(a uniform `draw`-subset of a `pool`-set misses k marked items)."""
    if draw <= 0 or k <= 0:
        return 1.0
    if draw > pool - k:
        return 0.0
    return comb(pool - k, draw) / comb(pool, draw)


def hand_hidden(match: ShantaMatch) -> bool:
    """Dark bidding: hands are not visible yet (mirrors match.view's `hand_hidden`)."""
    return not match.trump_visible()


def all_tricks(match: ShantaMatch) -> list[list[Play]]:
    """Every trick of the deal (the last one may be the one on the table)."""
    n, plays = match.n, match.deal_plays
    return [plays[i:i + n] for i in range(0, len(plays), n)]


def wants_more(match: ShantaMatch, seat: int) -> int:
    """Tricks still wanted: Plus → 99, Minus → 0, bidding modes → bid − taken (may be < 0)."""
    mode = match.spec.mode
    if mode is ModeType.PLUS:
        return 99
    if mode is ModeType.MINUS:
        return 0
    bid = match.bids[seat]
    return 0 if bid is None else bid - match.taken[seat]


def tricks_left(match: ShantaMatch) -> int:
    return max(len(h) for h in match.hands)


@dataclass
class Knowledge:
    seat: int
    n: int
    trump: Suit | None  # None also while hidden
    trump_hidden: bool
    my_hand: list[Card]  # [] while hidden (dark bidding)
    my_mask: int
    played_by: list[int]  # mask of cards each seat has shown this deal
    played: int  # every card that hit the table this deal (incl. current trick)
    out_of_play: int  # visible trump card lying under the deck
    trump_card_dealt: bool  # all 36 dealt: the shown trump card is in someone's hand
    unseen: int  # location hidden from me
    forbidden: list[int]  # cards seat s provably does not hold (never includes 7♠)
    voids: list[list[bool]]
    counts: list[int]  # public card counts per seat
    deck_rest: int  # undealt cards (excluding the visible trump card)
    trick: list[Play]
    turn: int | None
    phase: Phase

    # -------------------------------------------------------------- derived counts

    @property
    def opponents(self) -> list[int]:
        return [(self.seat + i) % self.n for i in range(1, self.n)]

    def allowed(self, s: int) -> int:
        """Unseen cards seat s may hold."""
        return self.unseen & ~self.forbidden[s]

    def suit_unseen(self, si: int) -> int:
        return (self.unseen & SUIT_MASK[si]).bit_count()

    def trumps_out(self) -> int:
        return 0 if self.trump is None else self.suit_unseen(SUIT_INDEX[self.trump])

    def highest_unseen(self, si: int) -> int:
        """Highest unseen rank of suit (6..14), 0 if none (7♠ excluded)."""
        m = self.unseen & SUIT_MASK[si]
        return 0 if not m else DECK[m.bit_length() - 1].rank

    def seven_out(self) -> bool:
        return bool(self.unseen & SEVEN_BIT)

    def is_master(self, card: Card) -> bool:
        """No unseen card of the same suit ranks higher."""
        si = SUIT_INDEX[card.suit]
        return not (self.unseen & _ABOVE[(si, int(card.rank))])

    # -------------------------------------------------------------- probabilities

    def p_none(self, o: int, mask: int) -> float:
        a = self.allowed(o)
        return hyper_none(a.bit_count(), (mask & a).bit_count(), self.counts[o])

    def hold_probs(self, iters: int = 50, tol: float = 1e-4) -> np.ndarray:
        """[36, n] P(seat holds card) (my row = my hand when visible; seen cards are 0).

        Closed form (count / unseen) without constraints, otherwise iterative proportional
        fitting of the cards × locations matrix (rows → 1, columns → hand counts)."""
        out = np.zeros((36, self.n), dtype=np.float64)
        for c in self.my_hand:
            out[CARD_INDEX[c], self.seat] = 1.0
        u = self.unseen
        if not u:
            return out
        locs = self.opponents + ([self.seat] if not self.my_hand and self.counts[self.seat] else [])
        idx = bitidx(u)  # unseen card indices
        forb = [self.forbidden[s] & u if s != self.seat else 0 for s in locs]
        total = len(idx)
        if not any(forb):
            for s in locs:
                out[idx, s] = self.counts[s] / total
            return out
        cols = len(locs) + 1  # + undealt deck
        m = np.ones((len(idx), cols), dtype=np.float64)
        for j, f in enumerate(forb):
            if f:
                m[:, j] = 1.0 - bitvec(f)[idx]
        target = np.array([self.counts[s] for s in locs] + [self.deck_rest], dtype=np.float64)
        if self.deck_rest == 0:
            m[:, -1] = 0.0
        for _ in range(iters):
            rs = m.sum(axis=1, keepdims=True)
            m /= np.where(rs > 0, rs, 1.0)
            cs = m.sum(axis=0)
            if np.abs(cs - target).max() < tol:
                break
            m *= np.divide(target, cs, out=np.zeros_like(cs), where=cs > 0)
        for j, s in enumerate(locs):
            out[idx, s] = m[:, j]
        return out

    def p_beat(self, o: int, lead_si: int, pick: str, my_si: int, my_rank: int) -> float:
        """P(opponent o, still to act, can beat my currently-winning card)."""
        n7 = SEVEN_BIT
        L = SUIT_MASK[lead_si]
        pn = self.p_none
        tsi = SUIT_INDEX[self.trump] if self.trump is not None else None
        if my_si == lead_si and (tsi is None or tsi != lead_si):
            hi = _ABOVE[(lead_si, my_rank)]
            if pick == "lowest":
                lo = _BELOW[(lead_si, my_rank)]
                if tsi is None:
                    nb = pn(o, n7) - pn(o, n7 | lo) + pn(o, n7 | L)
                else:
                    nb = pn(o, n7) - pn(o, n7 | lo) + pn(o, n7 | L | SUIT_MASK[tsi])
            else:
                nb = pn(o, n7 | hi)
                if tsi is not None:
                    nb -= pn(o, n7 | L) - pn(o, n7 | L | SUIT_MASK[tsi])
        elif tsi is not None and my_si == tsi and lead_si != tsi:
            thi = _ABOVE[(tsi, my_rank)]
            nb = pn(o, n7) - (pn(o, n7 | L) - pn(o, n7 | L | thi))
        elif tsi is not None and my_si == tsi == lead_si:
            if pick == "lowest":
                lo = _BELOW[(lead_si, my_rank)]
                nb = pn(o, n7 | L) + pn(o, n7) - pn(o, n7 | lo)
            else:
                nb = pn(o, n7 | _ABOVE[(lead_si, my_rank)])
        else:
            return 1.0  # an off-suit non-trump card never stays on top
        return min(1.0, max(0.0, 1.0 - nb))

    def p_win(self, play: Play, as_lead: bool = False) -> float:
        """P(`play` by me wins the trick if played now (or led to an empty trick if as_lead)."""
        trick = [] if as_lead else self.trick
        full = trick + [play]
        if full[trick_winner(full, self.trump)].player != self.seat:
            return 0.0
        if play.is_seven and play.seven_mode in _WINNING_SEVEN:
            return 1.0
        req = requirement(full, self.trump)
        if play.is_seven:  # LEAD_LOW_SUIT (DUMP never wins: the leader holds the led suit)
            my_si, my_rank = SUIT_INDEX[play.declared_suit], 5
        else:
            my_si, my_rank = SUIT_INDEX[play.card.suit], int(play.card.rank)
        rest = self.n - len(full)
        p = 1.0
        for i in range(1, rest + 1):
            o = (self.seat + i) % self.n
            p *= 1.0 - self.p_beat(o, SUIT_INDEX[req.suit], req.pick, my_si, my_rank)
        return p

    def p_card_wins(self, card: Card, legal: list[Play] | None = None, as_lead: bool = False) -> float:
        """Best P(win) over the ways to play `card` now (0 if it is not legal now)."""
        if as_lead:
            if card == SEVEN_OF_SPADES:
                return 1.0
            return self.p_win(Play(self.seat, card), as_lead=True)
        if legal is None:
            return 0.0
        opts = [p for p in legal if p.card == card]
        return max((self.p_win(p) for p in opts), default=0.0)

    def p_trumped(self, si: int, opponents: list[int] | None = None) -> float:
        """P(at least one opponent is out of the suit but holds a trump) if the suit is led."""
        if self.trump is None or SUIT_INDEX[self.trump] == si:
            return 0.0
        S, T = SUIT_MASK[si], SUIT_MASK[SUIT_INDEX[self.trump]]
        q = 1.0
        for o in (self.opponents if opponents is None else opponents):
            q *= 1.0 - max(0.0, self.p_none(o, S) - self.p_none(o, S | T))
        return 1.0 - q

    # -------------------------------------------------------------- sampling

    def sample_hands(self, rng: random.Random, use_constraints: bool = True, tries: int = 30) -> list[list[Card]] | None:
        """Hidden hands (opponents; me too if my hand is hidden) consistent with what I know.

        Returns per-seat hands (mine = my real hand when visible). Most constrained seats are
        filled first; falls back to ignoring constraints if repeated attempts fail.
        """
        locs = [o for o in self.opponents]
        if not self.my_hand and self.counts[self.seat]:
            locs.append(self.seat)
        pool = cards_of(self.unseen)
        forb = {s: (self.forbidden[s] if (use_constraints and s != self.seat) else 0) for s in locs}
        order = sorted(locs, key=lambda s: (self.allowed(s) if forb[s] else self.unseen).bit_count() - self.counts[s])
        for attempt in range(tries + 1):
            relax = attempt == tries
            remaining = pool[:]
            rng.shuffle(remaining)
            hands: list[list[Card]] = [[] for _ in range(self.n)]
            ok = True
            for s in order:
                need = self.counts[s]
                if relax or not forb[s]:
                    take, remaining = remaining[:need], remaining[need:]
                else:
                    take, rest = [], []
                    for c in remaining:
                        if len(take) < need and not (forb[s] >> CARD_INDEX[c] & 1):
                            take.append(c)
                        else:
                            rest.append(c)
                    remaining = rest
                if len(take) < need:
                    ok = False
                    break
                hands[s] = take
            if ok:
                if self.my_hand:
                    hands[self.seat] = list(self.my_hand)
                return hands
        return None


def _public(match: ShantaMatch) -> tuple:
    """(played_by, forbidden, voids) from the table history, cached on the match and extended
    incrementally (rollouts call this on every move). Tuples are immutable, so clones may share."""
    plays = match.deal_plays
    n = match.n
    key = (match.deal_index, id(plays[0]) if plays else None)
    cache = match.__dict__.get("_ai_pub")
    if cache is not None and cache[0] == key and cache[1] <= len(plays):
        _, done, played_by, forbidden, voids = cache
        played_by, forbidden, voids = list(played_by), list(forbidden), list(voids)
    else:
        done, played_by, forbidden, voids = 0, [0] * n, [0] * n, [0] * n
    trump = match.trump
    for i in range(done, len(plays)):
        p = plays[i]
        played_by[p.player] |= 1 << CARD_INDEX[p.card]
        start = i - i % n
        if i == start or p.is_seven:
            continue  # leader / joker: tells nothing
        req = requirement(plays[start:i], trump)
        rsi = SUIT_INDEX[req.suit]
        if p.card.suit is not req.suit:
            voids[p.player] |= 1 << rsi
            forbidden[p.player] |= SUIT_MASK[rsi]
        elif req.pick == "highest":
            forbidden[p.player] |= _ABOVE[(rsi, int(p.card.rank))]
        elif req.pick == "lowest":
            forbidden[p.player] |= _BELOW[(rsi, int(p.card.rank))]
    out = (key, len(plays), tuple(played_by), tuple(forbidden), tuple(voids))
    match.__dict__["_ai_pub"] = out
    return out


def infer(match: ShantaMatch, seat: int) -> Knowledge:
    n = match.n
    hidden = hand_hidden(match)
    my_hand = [] if hidden else list(match.hands[seat])
    trump = None if hidden else match.trump
    _, _, pb, fb, vb = _public(match)
    played_by, forbidden = list(pb), list(fb)
    voids = [[bool(v >> i & 1) for i in range(4)] for v in vb]
    played = 0
    for m in played_by:
        played |= m
    dealt = match.spec.hand_size * n
    dealt_all = dealt >= 36
    out = 0
    if match.trump_card is not None and not hidden and not dealt_all:
        out = 1 << CARD_INDEX[match.trump_card]
    my_mask = mask_of(my_hand)
    unseen = FULL & ~(played | out | my_mask)
    counts = [len(h) for h in match.hands]
    deck_rest = 36 - dealt - (1 if out else 0)
    return Knowledge(
        seat=seat, n=n, trump=trump, trump_hidden=hidden, my_hand=my_hand, my_mask=my_mask,
        played_by=played_by, played=played, out_of_play=out,
        trump_card_dealt=bool(match.trump_card is not None and dealt_all and not hidden),
        unseen=unseen, forbidden=forbidden, voids=voids, counts=counts, deck_rest=deck_rest,
        trick=list(match.trick), turn=match.turn, phase=match.phase,
    )
