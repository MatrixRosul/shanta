"""Common playing-card primitives shared by all games on the platform."""

from __future__ import annotations

import random
from dataclasses import dataclass
from enum import Enum, IntEnum


class Suit(str, Enum):
    HEARTS = "H"
    DIAMONDS = "D"
    CLUBS = "C"
    SPADES = "S"

    @property
    def symbol(self) -> str:
        return {"H": "♥", "D": "♦", "C": "♣", "S": "♠"}[self.value]


class Rank(IntEnum):
    SIX = 6
    SEVEN = 7
    EIGHT = 8
    NINE = 9
    TEN = 10
    JACK = 11
    QUEEN = 12
    KING = 13
    ACE = 14

    @property
    def label(self) -> str:
        return {11: "J", 12: "Q", 13: "K", 14: "A"}.get(self.value, str(self.value))


_RANK_BY_LABEL = {r.label: r for r in Rank}


@dataclass(frozen=True, order=True)
class Card:
    suit: Suit
    rank: Rank

    @property
    def code(self) -> str:
        """Compact ASCII code, e.g. '7S', '10D', 'AH'."""
        return f"{self.rank.label}{self.suit.value}"

    def __str__(self) -> str:
        return f"{self.rank.label}{self.suit.symbol}"

    def __repr__(self) -> str:
        return f"Card({self.code})"

    @classmethod
    def parse(cls, code: str) -> Card:
        code = code.strip().upper()
        return cls(Suit(code[-1]), _RANK_BY_LABEL[code[:-1]])


def cards(*codes: str) -> list[Card]:
    """Helper: cards('7S', 'AH') -> [Card(7S), Card(AH)]."""
    return [Card.parse(c) for c in codes]


def full_deck() -> list[Card]:
    """36-card deck, 6..A in four suits."""
    return [Card(s, r) for s in Suit for r in Rank]


def shuffled_deck(rng: random.Random | None = None) -> list[Card]:
    deck = full_deck()
    (rng or random.SystemRandom()).shuffle(deck)
    return deck
