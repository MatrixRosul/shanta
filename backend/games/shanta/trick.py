"""Shanta trick rules: legal plays, the 7♠ special card, trick winner.

See docs/rules/shanta.md, section 6.

Conventions:
- 7♠ is a "joker": it does not count as a spade for follow-suit obligations
  and may be played at any time.
- When 7♠ acts as "lowest card of suit X" it gets rank 5 (below the six).
"""

from __future__ import annotations

from dataclasses import dataclass
from enum import Enum

from engine.cards import Card, Rank, Suit

SEVEN_OF_SPADES = Card(Suit.SPADES, Rank.SEVEN)
_LOWEST_RANK = 5


class SevenMode(str, Enum):
    # 7♠ leads the trick
    LEAD_HIGH_TRUMP = "lead_high_trump"  # everyone must play their highest trump
    LEAD_HIGH_SUIT = "lead_high_suit"  # everyone must play highest of declared suit
    LEAD_LOW_SUIT = "lead_low_suit"  # 7♠ = lowest of declared suit; others play their lowest
    # 7♠ played into someone else's trick
    TAKE = "take"  # strongest card, beats everything
    DUMP = "dump"  # lowest card of the led suit


LEAD_MODES = {SevenMode.LEAD_HIGH_TRUMP, SevenMode.LEAD_HIGH_SUIT, SevenMode.LEAD_LOW_SUIT}
FOLLOW_MODES = {SevenMode.TAKE, SevenMode.DUMP}
_WINNING_MODES = {SevenMode.LEAD_HIGH_TRUMP, SevenMode.LEAD_HIGH_SUIT, SevenMode.TAKE}


class IllegalPlay(ValueError):
    pass


@dataclass(frozen=True)
class Play:
    player: int
    card: Card
    seven_mode: SevenMode | None = None
    declared_suit: Suit | None = None  # only for LEAD_HIGH_SUIT / LEAD_LOW_SUIT

    @property
    def is_seven(self) -> bool:
        return self.card == SEVEN_OF_SPADES


@dataclass(frozen=True)
class Requirement:
    """What a follower must play: a suit and which card of it.

    pick: 'any' (any card of the suit), 'highest' or 'lowest'.
    If the follower has no (non-7♠) card of the suit, anything goes.
    """

    suit: Suit
    pick: str = "any"


def led_suit(trick: list[Play]) -> Suit:
    lead = trick[0]
    if lead.is_seven:
        if lead.seven_mode is SevenMode.LEAD_HIGH_TRUMP:
            raise ValueError("led suit for HIGH_TRUMP depends on trump; use requirement()")
        assert lead.declared_suit is not None
        return lead.declared_suit
    return lead.card.suit


def requirement(trick: list[Play], trump: Suit | None) -> Requirement:
    lead = trick[0]
    if not lead.is_seven:
        return Requirement(lead.card.suit, "any")
    if lead.seven_mode is SevenMode.LEAD_HIGH_TRUMP:
        assert trump is not None
        return Requirement(trump, "highest")
    assert lead.declared_suit is not None
    pick = "highest" if lead.seven_mode is SevenMode.LEAD_HIGH_SUIT else "lowest"
    return Requirement(lead.declared_suit, pick)


def _effective_suit(play: Play, trick: list[Play], trump: Suit | None) -> Suit:
    if not play.is_seven:
        return play.card.suit
    if play.seven_mode is SevenMode.LEAD_LOW_SUIT:
        assert play.declared_suit is not None
        return play.declared_suit
    if play.seven_mode is SevenMode.DUMP:
        return _trick_suit(trick, trump)
    return play.card.suit  # winning modes: irrelevant


def _trick_suit(trick: list[Play], trump: Suit | None) -> Suit:
    lead = trick[0]
    if lead.is_seven and lead.seven_mode is SevenMode.LEAD_HIGH_TRUMP:
        assert trump is not None
        return trump
    return led_suit(trick)


def _effective_rank(play: Play) -> int:
    if play.is_seven and play.seven_mode in (SevenMode.DUMP, SevenMode.LEAD_LOW_SUIT):
        return _LOWEST_RANK
    return int(play.card.rank)


def legal_plays(hand: list[Card], trick: list[Play], trump: Suit | None, player: int = 0) -> list[Play]:
    """All legal plays (including 7♠ variants) for `player` holding `hand`."""
    options: list[Play] = []

    if not trick:  # leading
        for c in hand:
            if c == SEVEN_OF_SPADES:
                if trump is not None:
                    options.append(Play(player, c, SevenMode.LEAD_HIGH_TRUMP))
                for s in Suit:
                    options.append(Play(player, c, SevenMode.LEAD_HIGH_SUIT, s))
                    options.append(Play(player, c, SevenMode.LEAD_LOW_SUIT, s))
            else:
                options.append(Play(player, c))
        return options

    req = requirement(trick, trump)
    regular = [c for c in hand if c != SEVEN_OF_SPADES]
    of_suit = [c for c in regular if c.suit == req.suit]

    if of_suit:
        if req.pick == "highest":
            allowed = [max(of_suit, key=lambda c: c.rank)]
        elif req.pick == "lowest":
            allowed = [min(of_suit, key=lambda c: c.rank)]
        else:
            allowed = of_suit
    else:
        allowed = regular

    options = [Play(player, c) for c in allowed]
    if SEVEN_OF_SPADES in hand:  # 7♠ is a joker: always playable
        options.append(Play(player, SEVEN_OF_SPADES, SevenMode.TAKE))
        options.append(Play(player, SEVEN_OF_SPADES, SevenMode.DUMP))
    return options


def validate_play(play: Play, hand: list[Card], trick: list[Play], trump: Suit | None) -> None:
    if play.card not in hand:
        raise IllegalPlay(f"Карти {play.card} немає на руці")
    legal = legal_plays(hand, trick, trump, play.player)
    if play not in legal:
        raise IllegalPlay(f"Так піти {play.card} зараз не можна")


def trick_winner(trick: list[Play], trump: Suit | None) -> int:
    """Return the index (in `trick`) of the winning play."""
    for i, p in enumerate(trick):
        if p.is_seven and p.seven_mode in _WINNING_MODES:
            return i

    suit = _trick_suit(trick, trump)
    scored = [(i, _effective_suit(p, trick, trump), _effective_rank(p)) for i, p in enumerate(trick)]

    if trump is not None:
        trumps = [(i, r) for i, s, r in scored if s == trump]
        if trumps:
            return max(trumps, key=lambda x: x[1])[0]

    followers = [(i, r) for i, s, r in scored if s == suit]
    return max(followers, key=lambda x: x[1])[0]
