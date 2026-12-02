"""Fast cloning of a ShantaMatch for simulation (determinized worlds)."""

from __future__ import annotations

from engine.cards import Card
from games.shanta.match import ShantaMatch


def clone(match: ShantaMatch, hands: list[list[Card]] | None = None) -> ShantaMatch:
    """Shallow-but-safe copy of the current deal state. `hands` replaces all hands (a sampled world).

    The clone shares immutable things (config, schedule, rng is replaced by the caller if needed)
    and copies every list the engine mutates during a deal. History is truncated (we only play
    to the end of the current deal).
    """
    m = ShantaMatch.__new__(ShantaMatch)
    d = match.__dict__
    m.__dict__.update(d)
    m.hands = [list(h) for h in (hands if hands is not None else match.hands)]
    m.scores = list(match.scores)
    m.history = []
    m.bids = list(match.bids)
    m.taken = list(match.taken)
    m.trick = list(match.trick)
    m.deal_plays = list(match.deal_plays)
    m.last_won = list(match.last_won)
    return m
