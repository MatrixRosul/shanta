"""Observation encoder and the 65-action space (docs/ai.md «Простір дій»).

`encode(match, seat)` returns a fixed-size float32 vector that contains ONLY what `seat` may know:
own hand (zeroed while hidden in dark bidding), cards on the table this deal, the visible trump
card, bids/taken, inferred voids. Seats are relative: index 0 = me, 1 = next clockwise, …
Works for 2–6 players (absent seats are zero with `present=0`).

Actions (65):
  0..18   bid value
  19..53  regular card (36-card deck without 7♠, deck order H,D,C,S × 6..A)
  54      7♠ lead «старший козир»
  55..58  7♠ lead «старша [масть]» H,D,C,S
  59..62  7♠ lead «найнижча [масть]» H,D,C,S
  63      7♠ «забрати» (follow)
  64      7♠ «скинути» (follow)
"""

from __future__ import annotations

import numpy as np

from ai.knowledge import CARD_INDEX, DECK, SEVEN_IDX, SUIT_INDEX, SUITS, Knowledge, hand_hidden, infer
from engine.cards import Card
from games.shanta.match import ModeType, Phase, ShantaMatch
from games.shanta.trick import SEVEN_OF_SPADES, Play, SevenMode, requirement

MAX_PLAYERS = 6
MAX_BID = 18
N_BIDS = MAX_BID + 1
N_CARDS = 35
CARD_BASE = N_BIDS  # 19
SEVEN_BASE = CARD_BASE + N_CARDS  # 54
N_ACTIONS = SEVEN_BASE + 11  # 65

_REGULAR = [c for c in DECK if c != SEVEN_OF_SPADES]
_REG_INDEX = {c: i for i, c in enumerate(_REGULAR)}
_MODES = list(ModeType)
_SEVEN_MODES = list(SevenMode)


# ------------------------------------------------------------------ actions

def to_action(x: Play | int) -> int:
    """Bid (int) or Play -> action index."""
    if isinstance(x, int):
        if not 0 <= x <= MAX_BID:
            raise ValueError(f"bid out of range: {x}")
        return x
    if not x.is_seven:
        return CARD_BASE + _REG_INDEX[x.card]
    m = x.seven_mode
    if m is SevenMode.LEAD_HIGH_TRUMP:
        return SEVEN_BASE
    if m is SevenMode.LEAD_HIGH_SUIT:
        return SEVEN_BASE + 1 + SUIT_INDEX[x.declared_suit]
    if m is SevenMode.LEAD_LOW_SUIT:
        return SEVEN_BASE + 5 + SUIT_INDEX[x.declared_suit]
    if m is SevenMode.TAKE:
        return SEVEN_BASE + 9
    if m is SevenMode.DUMP:
        return SEVEN_BASE + 10
    raise ValueError(f"bad play: {x}")


def from_action(idx: int, match: ShantaMatch, seat: int) -> Play | int:
    """Action index -> bid value (int) or Play for `seat` (not validated; use the mask)."""
    if idx < CARD_BASE:
        return idx
    if idx < SEVEN_BASE:
        return Play(seat, _REGULAR[idx - CARD_BASE])
    k = idx - SEVEN_BASE
    if k == 0:
        return Play(seat, SEVEN_OF_SPADES, SevenMode.LEAD_HIGH_TRUMP)
    if k <= 4:
        return Play(seat, SEVEN_OF_SPADES, SevenMode.LEAD_HIGH_SUIT, SUITS[k - 1])
    if k <= 8:
        return Play(seat, SEVEN_OF_SPADES, SevenMode.LEAD_LOW_SUIT, SUITS[k - 5])
    if k == 9:
        return Play(seat, SEVEN_OF_SPADES, SevenMode.TAKE)
    if k == 10:
        return Play(seat, SEVEN_OF_SPADES, SevenMode.DUMP)
    raise ValueError(f"action out of range: {idx}")


def legal_actions(match: ShantaMatch, seat: int) -> list[int]:
    bids = match.allowed_bids(seat)
    if bids is not None:
        return list(bids)
    plays = match.legal_plays(seat)
    return [to_action(p) for p in plays] if plays else []


def action_mask(match: ShantaMatch, seat: int) -> np.ndarray:
    mask = np.zeros(N_ACTIONS, dtype=bool)
    mask[legal_actions(match, seat)] = True
    return mask


def apply_action(match: ShantaMatch, seat: int, idx: int) -> None:
    a = from_action(idx, match, seat)
    if isinstance(a, int):
        match.bid(seat, a)
    else:
        match.play(seat, a.card, a.seven_mode, a.declared_suit)


# ------------------------------------------------------------------ observation layout

def _layout(knowledge: bool = True) -> dict[str, tuple[int, int]]:
    parts = [
        ("hand", 36),
        ("played_before", 36),  # cards from closed tricks this deal
        ("trick_cards", MAX_PLAYERS * 36),  # current trick, by relative seat of who played
        ("trick_seven_mode", len(_SEVEN_MODES)),
        ("trick_seven_suit", 4),
        ("req_suit", 4),  # what I must follow (suit)
        ("req_pick", 3),  # any / highest / lowest
        ("leading", 1),  # I'm leading (empty trick, my turn)
        ("trump", 6),  # H D C S / none / hidden
        ("trump_card", 36),  # the visible trump card
        ("trump_card_where", 2),  # under the deck (out of play) / dealt to someone
        ("mode", len(_MODES)),
        ("phase", 2),  # bidding / playing
        ("players", 5),  # one-hot n = 2..6
        ("pos_from_first", MAX_PLAYERS),  # my relative position from the deal's first seat
        ("pos_in_trick", MAX_PLAYERS),  # how many cards are already in the trick
        ("scalars", 6),  # hand_size/18, my cards/18, tricks left/18, sum bids/18, dark mult/10, bids-hand diff
        ("seven_played", 1),
        ("seven_in_hand", 1),
        # per relative seat: present, bid/18, has_bid, taken/18, need/18, cards/18, is_first, is_leader,
        #                    is_turn, voids×4
        ("seats", MAX_PLAYERS * 13),
    ]
    if knowledge:
        parts += [
            ("k_unseen", 36),  # location hidden from me
            ("k_hold", (MAX_PLAYERS - 1) * 36),  # P(relative opponent r=1..5 holds card)
            ("k_suit_left", 4),  # unseen cards per suit / 9
            ("k_trumps_out", 1),  # unseen trumps / 9
            ("k_top_rank", 4),  # highest unseen rank per suit, (rank-5)/9, 0 = none
            ("k_seven_out", 1),
            ("k_p_win", 36),  # per card in my hand: P(wins if played now; if not my turn — if led)
            ("k_p_trumped", 36),  # per card in my hand: P(its suit gets ruffed when led)
            ("k_suit_trumped", 4),
        ]
    out, off = {}, 0
    for name, size in parts:
        out[name] = (off, size)
        off += size
    out["_size"] = (off, 0)
    return out


LAYOUT = _layout(True)
LAYOUT_BASE = _layout(False)
OBS_SIZE = LAYOUT["_size"][0]
OBS_SIZE_BASE = LAYOUT_BASE["_size"][0]


def obs_size(knowledge: bool = True) -> int:
    return OBS_SIZE if knowledge else OBS_SIZE_BASE


def encode(match: ShantaMatch, seat: int, knowledge: bool = True) -> np.ndarray:
    """Observation for `seat`. `knowledge=False` drops the card-counting block (ablation)."""
    layout = LAYOUT if knowledge else LAYOUT_BASE
    v = np.zeros(layout["_size"][0], dtype=np.float32)
    n = match.n
    rel = lambda s: (s - seat) % n  # noqa: E731
    k = infer(match, seat)
    hidden = hand_hidden(match)

    def put(name: str, i: int, val: float = 1.0) -> None:
        off, size = layout[name]
        assert 0 <= i < size, (name, i)
        v[off + i] = val

    for c in k.my_hand:
        put("hand", CARD_INDEX[c])
    if SEVEN_OF_SPADES in k.my_hand:
        put("seven_in_hand", 0)

    on_table = match.trick
    before = k.played
    for p in on_table:
        before &= ~(1 << CARD_INDEX[p.card])
    while before:
        low = before & -before
        put("played_before", low.bit_length() - 1)
        before ^= low
    for p in on_table:
        put("trick_cards", rel(p.player) * 36 + CARD_INDEX[p.card])
        if p.is_seven:
            put("trick_seven_mode", _SEVEN_MODES.index(p.seven_mode))
            if p.declared_suit is not None:
                put("trick_seven_suit", SUIT_INDEX[p.declared_suit])
    if k.played >> SEVEN_IDX & 1:
        put("seven_played", 0)

    trick_open = match.phase is Phase.PLAYING
    if trick_open and on_table:
        req = requirement(on_table, match.trump)
        put("req_suit", SUIT_INDEX[req.suit])
        put("req_pick", ("any", "highest", "lowest").index(req.pick))
    if trick_open and not on_table and match.turn == seat:
        put("leading", 0)

    if hidden:
        put("trump", 5)
    else:
        put("trump", 4 if match.trump is None else SUIT_INDEX[match.trump])
        if match.trump_card is not None:
            put("trump_card", CARD_INDEX[match.trump_card])
            put("trump_card_where", 1 if k.trump_card_dealt else 0)

    put("mode", _MODES.index(match.spec.mode))
    if match.phase is Phase.BIDDING:
        put("phase", 0)
    elif match.phase in (Phase.PLAYING, Phase.TRICK_COMPLETE):
        put("phase", 1)
    put("players", n - 2)
    put("pos_from_first", rel_from(match.first_seat, seat, n))
    if trick_open:
        put("pos_in_trick", len(on_table))

    h = match.spec.hand_size
    my_cards = 0 if hidden else len(match.hands[seat])
    left = max(len(x) for x in match.hands)
    bids_sum = sum(b for b in match.bids if b is not None)
    off, _ = layout["scalars"]
    v[off:off + 6] = (
        h / 18, my_cards / 18, left / 18, bids_sum / 18,
        (match.config.dark_multiplier if match.spec.mode is ModeType.DARK else 1) / 10,
        (bids_sum - h) / 18,
    )

    leader = on_table[0].player if on_table else None
    off, _ = layout["seats"]
    for s in range(n):
        r = rel(s)
        b = match.bids[s]
        base = off + r * 13
        row = [
            1.0,
            (b or 0) / 18,
            1.0 if b is not None else 0.0,
            match.taken[s] / 18,
            ((b - match.taken[s]) / 18) if b is not None else 0.0,
            len(match.hands[s]) / 18,  # public card count
            1.0 if s == match.first_seat else 0.0,
            1.0 if s == leader else 0.0,
            1.0 if s == match.turn else 0.0,
        ] + [1.0 if x else 0.0 for x in k.voids[s]]
        v[base:base + 13] = row
    if knowledge:
        _encode_knowledge(v, layout, match, seat, k)
    return v


def _encode_knowledge(v: np.ndarray, layout: dict, match: ShantaMatch, seat: int, k: Knowledge) -> None:
    n = match.n
    off = layout["k_unseen"][0]
    u = k.unseen
    while u:
        low = u & -u
        v[off + low.bit_length() - 1] = 1.0
        u ^= low
    hp = k.hold_probs()
    off = layout["k_hold"][0]
    for r in range(1, n):
        s = (seat + r) % n
        v[off + (r - 1) * 36: off + r * 36] = hp[:, s]
    off = layout["k_suit_left"][0]
    for si in range(4):
        v[off + si] = k.suit_unseen(si) / 9
    v[layout["k_trumps_out"][0]] = k.trumps_out() / 9
    off = layout["k_top_rank"][0]
    for si in range(4):
        top = k.highest_unseen(si)
        v[off + si] = (top - 5) / 9 if top else 0.0
    v[layout["k_seven_out"][0]] = 1.0 if k.seven_out() else 0.0
    off_t = layout["k_suit_trumped"][0]
    pt = [k.p_trumped(si) for si in range(4)]
    v[off_t:off_t + 4] = pt
    if not k.my_hand:
        return
    my_turn = match.phase is Phase.PLAYING and match.turn == seat
    legal = match.legal_plays(seat) if my_turn else None
    off_w = layout["k_p_win"][0]
    off_r = layout["k_p_trumped"][0]
    for c in k.my_hand:
        ci = CARD_INDEX[c]
        v[off_w + ci] = k.p_card_wins(c, legal) if my_turn else k.p_card_wins(c, as_lead=True)
        if c != SEVEN_OF_SPADES:
            v[off_r + ci] = pt[SUIT_INDEX[c.suit]]


def rel_from(origin: int, seat: int, n: int) -> int:
    """Seat's position counted clockwise from `origin`."""
    return (seat - origin) % n


def decode_card(i: int) -> Card:
    return DECK[i]


__all__ = [
    "N_ACTIONS", "OBS_SIZE", "OBS_SIZE_BASE", "obs_size", "LAYOUT", "encode", "action_mask", "legal_actions", "to_action", "from_action",
    "apply_action", "SEVEN_IDX",
]
