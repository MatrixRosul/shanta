"""«Говно» — reaction card game engine. See docs/rules/govno.md.

Pure, synchronous state machine: no I/O, no wall clock. Time comes in as arguments
(`slap(seat, at_ms)` — the platform's latency-compensated receive time), randomness
via an injected `random.Random`. The platform drives the reaction window and the
pause after a taken pile (`advance()`).
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from enum import Enum

from engine.cards import Card, full_deck
from games.base import GameError

MIN_PLAYERS = 2
MAX_PLAYERS = 6
DECK_SIZE = 36


class Phase(str, Enum):
    PLAYING = "playing"  # waiting for `turn` to throw
    REACTION = "reaction"  # a match: waiting for every player still in the game to slap
    COLLECT = "collect"  # a pile was just taken: short pause, then PLAYING (taker throws)
    FINISHED = "finished"


def match_kind(prev: Card | None, card: Card) -> str | None:
    """How `card` matches the previous top card: "suit" | "rank" | "both" | None (rules §4)."""
    if prev is None:
        return None
    suit, rank = prev.suit == card.suit, prev.rank == card.rank
    if suit and rank:
        return "both"
    return "suit" if suit else "rank" if rank else None


@dataclass
class Slap:
    seat: int
    at_ms: float
    forced: bool  # offline / timed out: counts as the last one regardless of time (rules §4)
    order: int  # arrival order, only as a stable tiebreak for the view


class GovnoGame:
    def __init__(self, players: int, rng: random.Random | None = None):
        if not MIN_PLAYERS <= players <= MAX_PLAYERS:
            raise GameError(f"Потрібно {MIN_PLAYERS}–{MAX_PLAYERS} гравців")
        self.n = players
        self.rng = rng or random.Random()
        deck = full_deck()
        self.rng.shuffle(deck)
        k = DECK_SIZE // players
        # decks[seat][-1] is the top card (thrown next)
        self.decks: list[list[Card]] = [deck[i * k:(i + 1) * k] for i in range(players)]
        self.aside: list[Card] = deck[players * k:]  # leftovers, not in play (rules §2)
        self.pile: list[Card] = []
        self.phase = Phase.PLAYING
        self.turn: int = self.rng.randrange(players)
        self.out = [False] * players
        self.places: list[int | None] = [None] * players
        self.scores = [0] * players
        self._next_place = 1
        self.match: str | None = None
        self.reactors: list[int] = []  # who must slap in the current reaction
        self.slaps: list[Slap] = []
        self.reaction_id = 0  # +1 per reaction window (the platform keys its timers by it)
        self.seq = 0
        self.last_take: dict | None = None
        self.history: list[dict] = []

    # ------------------------------------------------------------ queries

    @property
    def finished(self) -> bool:
        return self.phase is Phase.FINISHED

    @property
    def active(self) -> list[int]:
        return [s for s in range(self.n) if not self.out[s]]

    @property
    def pending_slappers(self) -> list[int]:
        if self.phase is not Phase.REACTION:
            return []
        done = {sl.seat for sl in self.slaps}
        return [s for s in self.reactors if s not in done]

    def ordered_slaps(self) -> list[Slap]:
        """By compensated time; forced ("last by rule") ones after everyone else."""
        return sorted(self.slaps, key=lambda sl: (sl.forced, sl.at_ms, sl.order))

    # ------------------------------------------------------------ actions

    def throw(self, seat: int) -> Card:
        if self.phase is Phase.FINISHED:
            raise GameError("Гра завершена")
        if self.out[seat]:
            raise GameError("Ти вже вийшов з гри")
        if self.phase is not Phase.PLAYING or seat != self.turn:
            raise GameError("Зараз не твій хід")
        card = self.decks[seat].pop()
        prev = self.pile[-1] if self.pile else None
        self.pile.append(card)
        self.seq += 1
        kind = match_kind(prev, card)
        if kind is not None:
            self.phase = Phase.REACTION
            self.match = kind
            self.reactors = self.active  # includes the thrower, even with 0 cards left (rules §6)
            self.slaps = []
            self.reaction_id += 1
            return card
        if not self.decks[seat]:
            self._go_out(seat)
            if self._check_finish():
                return card
        self.turn = self._next_active(seat)
        return card

    def slap(self, seat: int, at_ms: float, forced: bool = False) -> None:
        """A hand on the pile. Ignored when it means nothing (empty table, already slapped, pause)."""
        if self.phase is Phase.FINISHED:
            raise GameError("Гра завершена")
        if self.out[seat]:
            raise GameError("Ти вже вийшов з гри")
        if self.phase is Phase.PLAYING:  # a forced slap only exists in a reaction
            if self.pile and not forced:
                self._take(seat, "false_slap")  # no match: the first false slapper takes it (rules §4)
            return
        if self.phase is not Phase.REACTION or seat not in self.pending_slappers:
            return
        self.slaps.append(Slap(seat, float(at_ms), forced, len(self.slaps)))
        self.seq += 1
        if not self.pending_slappers:
            self._resolve()

    def advance(self) -> None:
        """After the COLLECT pause: the taker throws next."""
        if self.phase is Phase.COLLECT:
            self.phase = Phase.PLAYING

    # ------------------------------------------------------------ internals

    def _resolve(self) -> None:
        forced = [sl.seat for sl in self.slaps if sl.forced]
        if forced:
            candidates = forced
        else:
            latest = max(sl.at_ms for sl in self.slaps)
            candidates = [sl.seat for sl in self.slaps if sl.at_ms == latest]
        taker = self.rng.choice(sorted(candidates))
        reactors = self.reactors
        self._take(taker, "last")
        for s in reactors:  # the thrower of the last card leaves unless they took the pile back
            if s != taker and not self.decks[s] and not self.out[s]:
                self._go_out(s)
        self._check_finish()

    def _take(self, seat: int, reason: str) -> None:
        count = len(self.pile)
        deck = self.decks[seat] + self.pile
        self.rng.shuffle(deck)  # the whole deck is reshuffled (rules §5)
        self.decks[seat] = deck
        self.pile = []
        self.match = None
        self.reactors = []
        self.slaps = []
        self.seq += 1
        self.last_take = {"seq": self.seq, "seat": seat, "count": count, "reason": reason}
        self.history.append({"seat": seat, "count": count, "reason": reason})
        self.turn = seat
        self.phase = Phase.COLLECT

    def _go_out(self, seat: int) -> None:
        self.out[seat] = True
        self.places[seat] = self._next_place
        self.scores[seat] = self.n - self._next_place
        self._next_place += 1

    def _check_finish(self) -> bool:
        left = self.active
        if len(left) > 1:
            return False
        for s in left:  # the loser keeps their cards: last place, 0 points
            self.places[s] = self._next_place
            self.scores[s] = self.n - self._next_place
        self.phase = Phase.FINISHED
        self.match = None
        self.reactors = []
        self.slaps = []
        return True

    def _next_active(self, seat: int) -> int:
        for i in range(1, self.n + 1):
            s = (seat + i) % self.n
            if not self.out[s]:
                return s
        return seat  # unreachable while the game runs
