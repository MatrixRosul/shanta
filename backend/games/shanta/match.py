"""Full Shanta match: modes, deal schedule, trump, bidding, tricks, scoring.

Pure, synchronous state machine — no I/O. The server drives it and decides
when to call `advance()` (pauses after a trick / after a deal).
See docs/rules/shanta.md sections 2–5, 7, 10.
"""

from __future__ import annotations

import random
from dataclasses import dataclass, field
from enum import Enum

from engine.cards import Card, Suit, full_deck
from games.base import GameError  # re-exported: `from games.shanta.match import GameError` keeps working
from games.shanta.scoring import allowed_bids, score_bid, score_minus, score_plus
from games.shanta.trick import (
    SEVEN_OF_SPADES,
    IllegalPlay,
    Play,
    SevenMode,
    legal_plays,
    trick_winner,
    validate_play,
)

MIN_PLAYERS = 2
MAX_PLAYERS = 6


class ModeType(str, Enum):
    STANDARD = "standard"
    NO_TRUMP = "no_trump"
    PLUS = "plus"
    MINUS = "minus"
    DARK = "dark"

    @property
    def has_bidding(self) -> bool:
        return self not in (ModeType.PLUS, ModeType.MINUS)

    @property
    def has_trump(self) -> bool:
        return self is not ModeType.NO_TRUMP


class Phase(str, Enum):
    BIDDING = "bidding"
    PLAYING = "playing"
    TRICK_COMPLETE = "trick_complete"
    DEAL_COMPLETE = "deal_complete"
    FINISHED = "finished"


@dataclass
class MatchConfig:
    modes: list[ModeType] = field(default_factory=lambda: list(ModeType))
    # Defaults follow the house example «1 2 … 9 9 9 9 … 1 Б Б Б Б + + + + − − − −»:
    # every player gets to open the peak deal and every extra mode once.
    max_deal_repeats: str = "per_player"  # "once" | "per_player"
    extra_mode_deals: int | str = "per_player"  # 1..12 | "per_player"
    dark_multiplier: int = 2
    turn_seconds: int = 45
    max_cards: int | None = None  # cap on X; None = all (36 // players)

    @classmethod
    def from_dict(cls, d: dict) -> MatchConfig:
        if not isinstance(d, dict):
            raise GameError("Некоректні налаштування гри")

        def strict_int(key: str, default: int, msg: str) -> int:
            v = d.get(key, default)
            if isinstance(v, bool) or not isinstance(v, int):  # bool is an int subclass; floats/strings rejected
                raise GameError(msg)
            return v

        raw_modes = d.get("modes", [m.value for m in ModeType])
        if not isinstance(raw_modes, list) or not all(isinstance(m, str) for m in raw_modes):
            raise GameError("Невідомий режим гри")
        try:
            modes = [ModeType(m) for m in raw_modes]
        except ValueError as e:
            raise GameError("Невідомий режим гри") from e
        if not modes:
            raise GameError("Потрібен хоча б один режим")
        if len(set(modes)) != len(modes):
            raise GameError("Режими не повинні повторюватися")
        repeats = d.get("max_deal_repeats", "per_player")
        if repeats not in ("once", "per_player"):
            raise GameError("Повтори роздачі: «once» або «per_player»")
        extra_msg = "Роздач у додаткових режимах: 1–12 або «per_player»"
        extra = d.get("extra_mode_deals", "per_player")
        if extra != "per_player":
            extra = strict_int("extra_mode_deals", 0, extra_msg)
        mult = strict_int("dark_multiplier", 2, "Множник Тьомки: ціле число 1–10")
        secs = strict_int("turn_seconds", 45, "Таймер ходу: 0 (вимкнено) або 5–600 секунд")
        if extra != "per_player" and not 1 <= extra <= 12:
            raise GameError(extra_msg)
        if not 1 <= mult <= 10:
            raise GameError("Множник Тьомки: ціле число 1–10")
        if not (secs == 0 or 5 <= secs <= 600):
            raise GameError("Таймер ходу: 0 (вимкнено) або 5–600 секунд")
        cap_msg = "Максимум карт: ціле число 1–18 або «усі»"
        cap = d.get("max_cards")
        if cap is not None:
            cap = strict_int("max_cards", 0, cap_msg)
            if not 1 <= cap <= 18:
                raise GameError(cap_msg)
        return cls(modes, repeats, extra, mult, secs, cap)

    def to_dict(self) -> dict:
        return {
            "modes": [m.value for m in self.modes],
            "max_deal_repeats": self.max_deal_repeats,
            "extra_mode_deals": self.extra_mode_deals,
            "dark_multiplier": self.dark_multiplier,
            "turn_seconds": self.turn_seconds,
            "max_cards": self.max_cards,
        }


@dataclass(frozen=True)
class DealSpec:
    mode: ModeType
    hand_size: int


def max_hand(players: int) -> int:
    return 36 // players


def deal_schedule(config: MatchConfig, players: int) -> list[DealSpec]:
    x = max_hand(players)
    if config.max_cards is not None:
        x = min(x, config.max_cards)
    out: list[DealSpec] = []
    for mode in config.modes:
        if mode is ModeType.STANDARD:
            peak = players if config.max_deal_repeats == "per_player" else 1
            sizes = list(range(1, x)) + [x] * peak + list(range(x - 1, 0, -1))
            out += [DealSpec(mode, s) for s in sizes]
        else:
            n = players if config.extra_mode_deals == "per_player" else config.extra_mode_deals
            out += [DealSpec(mode, x)] * n
    return out


def _sort_hand(hand: list[Card], trump: Suit | None) -> list[Card]:
    order = [Suit.SPADES, Suit.HEARTS, Suit.CLUBS, Suit.DIAMONDS]  # alternating colours
    if trump is not None:
        order.remove(trump)
        order.append(trump)
    return sorted(hand, key=lambda c: (c != SEVEN_OF_SPADES, order.index(c.suit), c.rank))


class ShantaMatch:
    def __init__(self, players: int, config: MatchConfig | None = None, rng: random.Random | None = None):
        if not MIN_PLAYERS <= players <= MAX_PLAYERS:
            raise GameError(f"Для Шанти потрібно {MIN_PLAYERS}–{MAX_PLAYERS} гравців")
        self.n = players
        self.config = config or MatchConfig()
        self.rng = rng or random.SystemRandom()
        self.schedule = deal_schedule(self.config, players)
        self.seat_offset = self.rng.randrange(players)
        self.scores = [0] * players
        self.history: list[dict] = []
        self.deal_index = -1
        self.winners: list[int] | None = None
        self.last_trick: list[Play] = []
        self._start_deal(0)

    # ------------------------------------------------------------ deal setup

    @property
    def spec(self) -> DealSpec:
        return self.schedule[self.deal_index]

    def _start_deal(self, index: int) -> None:
        self.deal_index = index
        spec = self.spec
        self.first_seat = (self.seat_offset + index) % self.n
        deck = full_deck()
        self.rng.shuffle(deck)
        reveal_first = spec.mode.has_trump and spec.hand_size * self.n >= len(deck)
        if reveal_first:
            # All 36 cards are dealt (rules §3.4): show a card for the trump, put it back, reshuffle —
            # nobody but its holder knows where it went.
            revealed = deck[-1]
            self.rng.shuffle(deck)

        self.hands: list[list[Card]] = [[] for _ in range(self.n)]
        dealt = spec.hand_size * self.n
        for i in range(dealt):
            self.hands[(self.first_seat + i) % self.n].append(deck[i])

        self.trump: Suit | None = None
        self.trump_card: Card | None = None
        self.trump_card_owner: int | None = None
        if spec.mode.has_trump:
            if dealt < len(deck):
                self.trump_card = deck[dealt]  # next card, shown under the deck
            else:
                self.trump_card = revealed
                # internal only (tests); never sent to clients
                self.trump_card_owner = next(s for s, h in enumerate(self.hands) if revealed in h)
            # 7♠ as the trump card means no trump this deal (rules §3.5)
            self.trump = None if self.trump_card == SEVEN_OF_SPADES else self.trump_card.suit

        self.hands = [_sort_hand(h, self.trump) for h in self.hands]
        self.bids: list[int | None] = [None] * self.n
        self.taken = [0] * self.n
        self.trick: list[Play] = []
        # every play of this deal in order (public info: all cards are shown on the table);
        # trick k = deal_plays[k*n:(k+1)*n]. Read-only helper for bots / AI observations.
        self.deal_plays: list[Play] = []
        self.trick_winner_seat: int | None = None
        self.last_trick = []
        # rules §6.1.6: each player may peek at their own most recent trick (this deal only)
        self.last_won: list[list[Play] | None] = [None] * self.n
        self.turn: int | None = self.first_seat
        self.phase = Phase.BIDDING if spec.mode.has_bidding else Phase.PLAYING

    # ------------------------------------------------------------ queries

    def trump_visible(self) -> bool:
        return not (self.spec.mode is ModeType.DARK and self.phase is Phase.BIDDING)

    def allowed_bids(self, seat: int) -> list[int] | None:
        if self.phase is not Phase.BIDDING or self.turn != seat:
            return None
        previous = [b for b in self.bids if b is not None]
        return allowed_bids(previous, self.spec.hand_size, self.n)

    def legal_plays(self, seat: int) -> list[Play] | None:
        if self.phase is not Phase.PLAYING or self.turn != seat:
            return None
        return legal_plays(self.hands[seat], self.trick, self.trump, seat)

    # ------------------------------------------------------------ actions

    def bid(self, seat: int, value: int) -> None:
        allowed = self.allowed_bids(seat)
        if allowed is None:
            raise GameError("Зараз не ваша черга замовляти")
        if value not in allowed:
            raise GameError(f"Замовлення {value} зараз заборонене")
        self.bids[seat] = value
        nxt = (seat + 1) % self.n
        if nxt == self.first_seat:
            self.phase = Phase.PLAYING
            self.turn = self.first_seat
        else:
            self.turn = nxt

    def play(self, seat: int, card: Card, seven_mode: SevenMode | None = None, declared_suit: Suit | None = None) -> None:
        if self.phase is not Phase.PLAYING or self.turn != seat:
            raise GameError("Зараз не ваш хід")
        play = Play(seat, card, seven_mode, declared_suit)
        try:
            validate_play(play, self.hands[seat], self.trick, self.trump)
        except IllegalPlay as e:
            raise GameError(str(e)) from e
        self.hands[seat].remove(card)
        self.trick.append(play)
        self.deal_plays.append(play)
        if len(self.trick) < self.n:
            self.turn = (seat + 1) % self.n
            return
        winner = self.trick[trick_winner(self.trick, self.trump)].player
        self.taken[winner] += 1
        self.trick_winner_seat = winner
        self.turn = None
        self.phase = Phase.TRICK_COMPLETE

    def advance(self) -> None:
        """Move past a pause phase (trick on the table / deal results)."""
        if self.phase is Phase.TRICK_COMPLETE:
            self.last_trick = self.trick
            winner = self.trick_winner_seat
            if winner is not None:
                self.last_won[winner] = self.trick
            self.trick = []
            self.trick_winner_seat = None
            if any(self.hands):
                self.phase = Phase.PLAYING
                self.turn = winner
            else:
                self._finish_deal()
        elif self.phase is Phase.DEAL_COMPLETE:
            if self.deal_index + 1 < len(self.schedule):
                self._start_deal(self.deal_index + 1)
            else:
                self.phase = Phase.FINISHED
                self.turn = None
                best = max(self.scores)
                self.winners = [s for s in range(self.n) if self.scores[s] == best]
        else:
            raise GameError(f"Немає чого продовжувати у фазі {self.phase.value}")

    def _points(self, seat: int) -> int:
        mode, taken, bid = self.spec.mode, self.taken[seat], self.bids[seat]
        if mode is ModeType.PLUS:
            return score_plus(taken)
        if mode is ModeType.MINUS:
            return score_minus(taken)
        assert bid is not None
        mult = self.config.dark_multiplier if mode is ModeType.DARK else 1
        return score_bid(bid, taken, mult)

    def _finish_deal(self) -> None:
        results = []
        for s in range(self.n):
            pts = self._points(s)
            self.scores[s] += pts
            results.append({"seat": s, "bid": self.bids[s], "taken": self.taken[s], "points": pts, "total": self.scores[s]})
        self.history.append({
            "deal_index": self.deal_index,
            "mode": self.spec.mode.value,
            "hand_size": self.spec.hand_size,
            "trump": self.trump.value if self.trump else None,
            "results": results,
        })
        self.phase = Phase.DEAL_COMPLETE
        self.turn = None

    def auto_action(self, seat: int) -> None:
        """Default move when the turn timer runs out."""
        bids = self.allowed_bids(seat)
        if bids is not None:
            self.bid(seat, min(bids))
            return
        options = self.legal_plays(seat)
        if options is None:
            return
        # rules §9: lowest non-trump card; a trump only if nothing else is legal; 7♠ only as a last resort
        regular = [p for p in options if not p.is_seven]
        plain = [p for p in regular if p.card.suit != self.trump]
        if plain or regular:
            p = min(plain or regular, key=lambda p: p.card.rank)
        elif not self.trick:  # leading with only 7♠: «Старший козир» if there is a trump, else «Старша ♥»
            p = next(
                (p for p in options if p.seven_mode is SevenMode.LEAD_HIGH_TRUMP),
                None,
            ) or next(p for p in options if p.seven_mode is SevenMode.LEAD_HIGH_SUIT and p.declared_suit is Suit.HEARTS)
        else:
            p = next(p for p in options if p.seven_mode in (SevenMode.DUMP, SevenMode.LEAD_LOW_SUIT))
        self.play(seat, p.card, p.seven_mode, p.declared_suit)

    # ------------------------------------------------------------ view

    def view(self, seat: int | None) -> dict:
        """Game state as seen by `seat` (None = spectator). See docs/protocol.md GameView."""
        visible = self.trump_visible()
        hidden = not visible  # dark bidding hides hands too
        my_bids = self.allowed_bids(seat) if seat is not None else None
        my_plays = self.legal_plays(seat) if seat is not None else None
        return {
            "phase": self.phase.value,
            "deal_index": self.deal_index,
            "deals_total": len(self.schedule),
            "schedule": [{"mode": d.mode.value, "hand_size": d.hand_size} for d in self.schedule],
            "mode": self.spec.mode.value,
            "hand_size": self.spec.hand_size,
            "first_seat": self.first_seat,
            "trump": self.trump.value if (self.trump and visible) else None,
            "trump_card": self.trump_card.code if (self.trump_card and visible) else None,
            "turn_seat": self.turn,
            "hand": [] if (seat is None or hidden) else [c.code for c in self.hands[seat]],
            "hand_hidden": hidden,
            "seats": [
                {
                    "seat": s,
                    "bid": self.bids[s],
                    "taken": self.taken[s],
                    "card_count": len(self.hands[s]),
                    "score": self.scores[s],
                }
                for s in range(self.n)
            ],
            "trick": [_play_dict(p) for p in self.trick],
            "trick_winner_seat": self.trick_winner_seat,
            "my_last_trick": [_play_dict(p) for p in self.last_won[seat]]
            if seat is not None and 0 <= seat < self.n and self.last_won[seat]
            else None,
            "allowed_bids": my_bids,
            "legal_plays": [_play_dict(p, with_seat=False) for p in my_plays] if my_plays is not None else None,
            "history": self.history,
            "winners": self.winners,
        }


def _play_dict(p: Play, with_seat: bool = True) -> dict:
    d = {
        "card": p.card.code,
        "seven_mode": p.seven_mode.value if p.seven_mode else None,
        "declared_suit": p.declared_suit.value if p.declared_suit else None,
    }
    if with_seat:
        d = {"seat": p.player, **d}
    return d
