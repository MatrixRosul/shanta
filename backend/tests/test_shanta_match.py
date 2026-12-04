"""Tests for the full match flow (docs/rules/shanta.md sections 2–5, 7, 10)."""

import random

import pytest

from engine.cards import Card
from games.shanta.bot import bot_action
from games.shanta.match import (
    DealSpec,
    GameError,
    MatchConfig,
    ModeType,
    Phase,
    ShantaMatch,
    deal_schedule,
)

ALL = list(ModeType)


def test_schedule_four_players_default():
    sched = deal_schedule(MatchConfig(), 4)
    std = [d.hand_size for d in sched if d.mode is ModeType.STANDARD]
    assert std == [1, 2, 3, 4, 5, 6, 7, 8, 9, 9, 9, 9, 8, 7, 6, 5, 4, 3, 2, 1]
    assert [d for d in sched if d.mode is not ModeType.STANDARD] == [
        *[DealSpec(ModeType.NO_TRUMP, 9)] * 4, *[DealSpec(ModeType.PLUS, 9)] * 4,
        *[DealSpec(ModeType.MINUS, 9)] * 4, *[DealSpec(ModeType.DARK, 9)] * 4,
    ]


def test_schedule_once_options():
    cfg = MatchConfig.from_dict({"max_deal_repeats": "once", "extra_mode_deals": 1})
    assert len(deal_schedule(cfg, 4)) == 17 + 4
    assert MatchConfig.from_dict({}).to_dict()["extra_mode_deals"] == "per_player"
    with pytest.raises(GameError):
        MatchConfig.from_dict({"extra_mode_deals": "lots"})


def test_schedule_peak_per_player_and_extra_deals():
    cfg = MatchConfig(modes=[ModeType.STANDARD, ModeType.PLUS], max_deal_repeats="per_player", extra_mode_deals=3)
    sched = deal_schedule(cfg, 6)
    std = [d.hand_size for d in sched if d.mode is ModeType.STANDARD]
    assert std == [1, 2, 3, 4, 5] + [6] * 6 + [5, 4, 3, 2, 1]
    assert sum(d.mode is ModeType.PLUS for d in sched) == 3


@pytest.mark.parametrize("n,x", [(2, 18), (3, 12), (4, 9), (5, 7), (6, 6)])
def test_max_hand(n, x):
    assert max(d.hand_size for d in deal_schedule(MatchConfig(), n)) == x


def _jump_to(match: ShantaMatch, index: int):
    match._start_deal(index)


def test_trump_from_leftover_deck():
    m = ShantaMatch(4, rng=random.Random(1))
    assert m.spec.hand_size == 1
    assert m.trump_card is not None and m.trump == m.trump_card.suit
    assert m.trump_card_owner is None
    assert all(m.trump_card not in h for h in m.hands)


def test_trump_when_all_cards_dealt_is_reshuffled_and_hidden():
    owners = set()
    for seed in range(40):
        m = ShantaMatch(4, rng=random.Random(seed))
        _jump_to(m, 8)  # 9 cards each
        assert m.spec.hand_size == 9
        assert m.trump_card in m.hands[m.trump_card_owner]
        assert m.trump == m.trump_card.suit or m.trump_card.code == "7S"
        owners.add((m.trump_card_owner - m.first_seat) % 4)
        assert "trump_card_owner_seat" not in m.view(0)
    assert len(owners) > 1  # not always the last player any more


def test_no_trump_mode_has_no_trump():
    m = ShantaMatch(3, MatchConfig(modes=[ModeType.NO_TRUMP]), rng=random.Random(3))
    assert m.trump is None and m.trump_card is None


def test_first_seat_rotates_and_bidding_order():
    m = ShantaMatch(3, rng=random.Random(4))
    f0 = m.first_seat
    assert m.turn == f0 and m.phase is Phase.BIDDING
    m.bid(f0, 0)
    with pytest.raises(GameError):
        m.bid(f0, 0)  # not your turn
    m.bid((f0 + 1) % 3, 0)
    with pytest.raises(GameError):
        m.bid((f0 + 2) % 3, 1)  # last bidder can't close sum to 1
    m.bid((f0 + 2) % 3, 0)
    assert m.phase is Phase.PLAYING and m.turn == f0
    for i in range(3):
        seat = m.turn
        p = m.legal_plays(seat)[0]
        m.play(seat, p.card, p.seven_mode, p.declared_suit)
    assert m.phase is Phase.TRICK_COMPLETE
    m.advance()
    assert m.phase is Phase.DEAL_COMPLETE
    assert len(m.history) == 1
    m.advance()
    assert m.first_seat == (f0 + 1) % 3 and m.spec.hand_size == 2


def test_plus_minus_skip_bidding():
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.PLUS]), rng=random.Random(5))
    assert m.phase is Phase.PLAYING and m.allowed_bids(m.turn) is None


def test_dark_hides_hand_and_trump_during_bidding():
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.DARK]), rng=random.Random(6))
    v = m.view(0)
    assert v["hand_hidden"] and v["hand"] == [] and v["trump"] is None and v["trump_card"] is None
    for _ in range(4):
        m.auto_action(m.turn)
    v = m.view(0)
    assert m.phase is Phase.PLAYING and not v["hand_hidden"] and len(v["hand"]) == 9 and v["trump"]


def test_view_shows_only_own_hand_and_legal_moves():
    m = ShantaMatch(4, rng=random.Random(7))
    turn = m.turn
    other = (turn + 1) % 4
    assert m.view(turn)["allowed_bids"] is not None
    assert m.view(other)["allowed_bids"] is None
    assert len(m.view(other)["hand"]) == 1


def test_play_wrong_card_rejected():
    m = ShantaMatch(2, MatchConfig(modes=[ModeType.PLUS]), rng=random.Random(8))
    other = (m.turn + 1) % 2
    with pytest.raises(GameError):
        m.play(m.turn, m.hands[other][0])


def _run_full_match(n: int, seed: int, cfg: MatchConfig | None = None) -> ShantaMatch:
    rng = random.Random(seed)
    m = ShantaMatch(n, cfg, rng=rng)
    steps = 0
    while m.phase is not Phase.FINISHED:
        if m.phase in (Phase.TRICK_COMPLETE, Phase.DEAL_COMPLETE):
            m.advance()
        else:
            bot_action(m, m.turn, rng)
        steps += 1
        assert steps < 20000
    return m


@pytest.mark.parametrize("n", [2, 3, 4, 5, 6])
@pytest.mark.parametrize("seed", range(5))
def test_full_match_with_bots_is_consistent(n, seed):
    m = _run_full_match(n, seed)
    assert len(m.history) == len(m.schedule)
    for deal in m.history:
        assert sum(r["taken"] for r in deal["results"]) == deal["hand_size"]
        if deal["mode"] not in ("plus", "minus"):
            assert sum(r["bid"] for r in deal["results"]) != deal["hand_size"]
    totals = [sum(d["results"][s]["points"] for d in m.history) for s in range(n)]
    assert totals == m.scores
    assert m.winners and all(m.scores[w] == max(m.scores) for w in m.winners)


def test_auto_action_completes_match():
    rng = random.Random(11)
    m = ShantaMatch(3, MatchConfig(modes=[ModeType.STANDARD, ModeType.DARK]), rng=rng)
    while m.phase is not Phase.FINISHED:
        if m.phase in (Phase.TRICK_COMPLETE, Phase.DEAL_COMPLETE):
            m.advance()
        else:
            m.auto_action(m.turn)
    assert m.winners


def test_config_validation():
    with pytest.raises(GameError):
        MatchConfig.from_dict({"modes": []})
    with pytest.raises(GameError):
        MatchConfig.from_dict({"modes": ["foo"]})
    cfg = MatchConfig.from_dict({"modes": ["dark", "standard"], "turn_seconds": 0})
    assert cfg.modes == [ModeType.DARK, ModeType.STANDARD] and cfg.turn_seconds == 0
    assert MatchConfig.from_dict(cfg.to_dict()) == cfg


def _find_seed_with_seven_trump(n: int, deal_index: int) -> ShantaMatch:
    for seed in range(5000):
        m = ShantaMatch(n, rng=random.Random(seed))
        m._start_deal(deal_index)
        if m.trump_card == Card.parse("7S"):
            return m
    raise AssertionError("no seed found")


def test_seven_of_spades_as_trump_card_means_no_trump():
    m = _find_seed_with_seven_trump(4, 0)  # leftover deck: 7♠ revealed under the deck
    assert m.trump is None and m.trump_card_owner is None
    v = m.view(0)
    assert v["trump"] is None and v["trump_card"] == "7S"


def test_seven_trump_when_all_dealt_means_no_trump():
    m = _find_seed_with_seven_trump(4, 8)  # 9 cards each, all 36 dealt
    assert m.trump is None
    assert Card.parse("7S") in m.hands[m.trump_card_owner]
    # Leading with 7♠ cannot call "highest trump" without a trump
    m.phase, m.turn = Phase.PLAYING, m.trump_card_owner
    modes = {p.seven_mode for p in m.legal_plays(m.trump_card_owner) if p.is_seven}
    assert modes and all(mode.value != "lead_high_trump" for mode in modes)


def test_view_contains_schedule_roadmap():
    m = ShantaMatch(4, MatchConfig.from_dict({"max_deal_repeats": "once", "extra_mode_deals": 1}), rng=random.Random(1))
    sched = m.view(0)["schedule"]
    assert len(sched) == m.view(0)["deals_total"] == 21
    assert sched[0] == {"mode": "standard", "hand_size": 1}
    assert [d["mode"] for d in sched[-4:]] == ["no_trump", "plus", "minus", "dark"]


def test_my_last_trick_is_private_and_only_the_latest():
    """Rules §6.1.6: a player sees only their own most recent trick, nobody else's."""
    m = ShantaMatch(3, MatchConfig(modes=[ModeType.PLUS]), rng=random.Random(5))  # no bidding, 12 cards
    won: dict[int, list[str]] = {}
    for _ in range(4):  # play four tricks
        while m.phase is Phase.PLAYING:
            seat = m.turn
            p = m.legal_plays(seat)[0]
            m.play(seat, p.card, p.seven_mode, p.declared_suit)
        cards = [p.card.code for p in m.trick]
        winner = m.trick_winner_seat
        m.advance()
        won[winner] = cards
        for s in range(3):
            v = m.view(s)
            mine = [p["card"] for p in v["my_last_trick"]] if v["my_last_trick"] else None
            assert mine == won.get(s)  # own latest trick only (overwritten by newer ones)
    assert m.view(None)["my_last_trick"] is None  # spectators see nothing
    m._start_deal(1)
    assert all(m.view(s)["my_last_trick"] is None for s in range(3))  # reset each deal


def test_max_cards_caps_schedule():
    from games.shanta.match import GameError, MatchConfig, deal_schedule

    cfg = MatchConfig.from_dict({"modes": ["standard", "plus"], "max_cards": 5, "max_deal_repeats": "once", "extra_mode_deals": 2})
    sizes = [d.hand_size for d in deal_schedule(cfg, 4)]
    assert sizes == [1, 2, 3, 4, 5, 4, 3, 2, 1, 5, 5]
    # a cap above 36 // N has no effect
    big = MatchConfig.from_dict({"modes": ["standard"], "max_cards": 18, "max_deal_repeats": "once"})
    assert max(d.hand_size for d in deal_schedule(big, 4)) == 9
    assert MatchConfig.from_dict({}).max_cards is None
    assert MatchConfig.from_dict({"max_cards": None}).to_dict()["max_cards"] is None
    for bad in (0, 19, 2.5, True, "5"):
        try:
            MatchConfig.from_dict({"max_cards": bad})
        except GameError:
            continue
        raise AssertionError(bad)


def test_max_cards_full_match_plays_through():
    from games.shanta.match import Phase

    cfg = MatchConfig.from_dict({"max_cards": 3, "max_deal_repeats": "once", "extra_mode_deals": 1})
    m = ShantaMatch(4, cfg, rng=random.Random(3))
    assert max(d.hand_size for d in m.schedule) == 3
    for _ in range(20000):
        if m.phase is Phase.FINISHED:
            break
        if m.phase in (Phase.BIDDING, Phase.PLAYING):
            m.auto_action(m.turn)
        else:
            m.advance()
    assert m.phase is Phase.FINISHED
