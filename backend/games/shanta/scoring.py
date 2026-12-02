"""Shanta scoring and bidding rules. See docs/rules/shanta.md, sections 5 and 7."""

from __future__ import annotations


def score_bid(bid: int, taken: int, multiplier: int = 1) -> int:
    """Standard / No-trump / Dark (with multiplier) scoring."""
    if taken == bid:
        points = 5 if bid == 0 else 10 * bid
    elif taken < bid:
        points = -10 * (bid - taken)
    else:
        points = taken
    return points * multiplier


def score_plus(taken: int) -> int:
    return -50 if taken == 0 else 10 * taken


def score_minus(taken: int) -> int:
    return 50 if taken == 0 else -10 * taken


def forbidden_bid(previous_bids: list[int], hand_size: int, players: int) -> int | None:
    """The bid the current player may NOT make, or None.

    Only the last bidder is restricted: the total must not equal hand_size.
    """
    if len(previous_bids) != players - 1:
        return None
    rest = hand_size - sum(previous_bids)
    return rest if 0 <= rest <= hand_size else None


def allowed_bids(previous_bids: list[int], hand_size: int, players: int) -> list[int]:
    banned = forbidden_bid(previous_bids, hand_size, players)
    return [b for b in range(hand_size + 1) if b != banned]
