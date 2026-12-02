"""Simple heuristic bot — good enough to fill seats and test the game solo."""

from __future__ import annotations

import random

from engine.cards import Rank
from games.shanta.match import ModeType, ShantaMatch
from games.shanta.trick import Play, SevenMode


def _estimate_tricks(match: ShantaMatch, seat: int) -> int:
    hand, trump = match.hands[seat], match.trump
    est = 0.0
    for c in hand:
        if c.suit is trump:
            est += 0.9 if c.rank >= Rank.QUEEN else 0.45
        elif c.rank == Rank.ACE:
            est += 0.8
        elif c.rank == Rank.KING:
            est += 0.35
    if any(c.code == "7S" for c in hand):
        est += 1
    return round(est)


def _wants_tricks(match: ShantaMatch, seat: int) -> bool:
    mode = match.spec.mode
    if mode is ModeType.PLUS:
        return True
    if mode is ModeType.MINUS:
        return False
    bid = match.bids[seat] or 0
    return match.taken[seat] < bid


def bot_action(match: ShantaMatch, seat: int, rng: random.Random | None = None) -> None:
    rng = rng or random.Random()
    bids = match.allowed_bids(seat)
    if bids is not None:
        if match.spec.mode is ModeType.DARK:
            target = rng.choice([0, 1, 1, 2]) if match.spec.hand_size > 2 else 0
        else:
            target = _estimate_tricks(match, seat)
        match.bid(seat, min(bids, key=lambda b: (abs(b - target), b)))
        return

    options = match.legal_plays(seat)
    if not options:
        return
    want = _wants_tricks(match, seat)
    regular = [p for p in options if not p.is_seven]
    sevens = {p.seven_mode: p for p in options if p.is_seven}

    chosen: Play
    if want:
        if SevenMode.TAKE in sevens and rng.random() < 0.6:
            chosen = sevens[SevenMode.TAKE]
        elif SevenMode.LEAD_HIGH_TRUMP in sevens:
            chosen = sevens[SevenMode.LEAD_HIGH_TRUMP]
        elif regular:
            chosen = max(regular, key=lambda p: (p.card.suit is match.trump, p.card.rank))
        else:
            chosen = next(iter(sevens.values()))
    else:
        if SevenMode.DUMP in sevens and rng.random() < 0.6:
            chosen = sevens[SevenMode.DUMP]
        elif regular:
            chosen = min(regular, key=lambda p: (p.card.suit is match.trump, p.card.rank))
        else:
            low = [p for p in sevens.values() if p.seven_mode in (SevenMode.DUMP, SevenMode.LEAD_LOW_SUIT)]
            chosen = rng.choice(low)
    match.play(seat, chosen.card, chosen.seven_mode, chosen.declared_suit)
