"""Audit: every rule and example from the user's original description, one test each.

Each test quotes (paraphrased in Ukrainian) the statement it checks. Tests drive the real
ShantaMatch engine where possible, not just helper functions.
"""

import random

import pytest

from engine.cards import Card, Rank, Suit, full_deck
from games.shanta.match import MatchConfig, ModeType, Phase, ShantaMatch, deal_schedule
from games.shanta.scoring import score_bid, score_minus, score_plus
from games.shanta.trick import SevenMode as M

H, D, C, S = Suit.HEARTS, Suit.DIAMONDS, Suit.CLUBS, Suit.SPADES


def table(hands: list[list[str]], trump: Suit | None, leader: int = 0, mode=ModeType.STANDARD) -> ShantaMatch:
    """A match positioned at the start of play with the given hands."""
    m = ShantaMatch(len(hands), MatchConfig(modes=[mode]), rng=random.Random(0))
    m.hands = [[Card.parse(c) for c in h] for h in hands]
    m.trump = trump
    m.phase = Phase.PLAYING
    m.turn = leader
    m.bids = [0] * len(hands)
    return m


def play(m: ShantaMatch, seat: int, code: str, mode: M | None = None, suit: Suit | None = None) -> None:
    m.play(seat, Card.parse(code), mode, suit)


def legal(m: ShantaMatch, seat: int) -> set[str]:
    return {p.card.code for p in m.legal_plays(seat)}


def winner(m: ShantaMatch) -> int:
    assert m.phase is Phase.TRICK_COMPLETE
    return m.trick_winner_seat


# ───────────────────────── Колода, гравці ─────────────────────────

def test_up_to_six_players():
    """«людей скільки завгодно до 6 ліміт»"""
    ShantaMatch(6)
    with pytest.raises(ValueError):
        ShantaMatch(7)


def test_deck_36_cards_six_to_ace_ace_highest():
    """«Карти від 6-А, А найбільший, 4 масті, 36 карт»"""
    deck = full_deck()
    assert len(deck) == 36 and {c.suit for c in deck} == set(Suit)
    assert min(Rank) == Rank.SIX and max(Rank) == Rank.ACE
    m = table([["6D"], ["AD"], ["KD"]], trump=H)
    play(m, 0, "6D"); play(m, 1, "AD"); play(m, 2, "KD")
    assert winner(m) == 1


# ───────────────────────── Роздачі ─────────────────────────

def test_standard_deal_sequence_four_players():
    """«1, 2, 3 … якщо 4 людини — 9 … потім 8, 7, … 1»"""
    cfg = MatchConfig(modes=[ModeType.STANDARD], max_deal_repeats="once")
    sizes = [d.hand_size for d in deal_schedule(cfg, 4)]
    assert sizes == [1, 2, 3, 4, 5, 6, 7, 8, 9, 8, 7, 6, 5, 4, 3, 2, 1]


def test_default_schedule_matches_house_example():
    """«1 2 … 9 9 9 9 … 1 Б Б Б Б + + + + − − − −» — за замовчуванням кожен гравець роздає пік і кожен режим"""
    sched = deal_schedule(MatchConfig(), 4)
    sym = {"no_trump": "Б", "plus": "+", "minus": "−", "dark": "Т"}
    line = [str(d.hand_size) if d.mode is ModeType.STANDARD else sym[d.mode.value] for d in sched]
    assert line == [*"12345678", "9", "9", "9", "9", *"87654321", *"ББББ", *"++++", *"−−−−", *"ТТТТ"]


def test_peak_one_round_per_player_option():
    """«роздається 9 один круг на кожного» (за замовчуванням)"""
    cfg = MatchConfig(modes=[ModeType.STANDARD], max_deal_repeats="per_player")
    sizes = [d.hand_size for d in deal_schedule(cfg, 4)]
    assert sizes.count(9) == 4


def test_trump_before_every_deal_and_cards_dealt():
    """«Роздаються карти і козир перед кожною роздачею»"""
    m = ShantaMatch(4, rng=random.Random(3))
    for _ in range(5):
        assert m.trump_card is not None
        assert all(len(h) == m.spec.hand_size for h in m.hands)
        while m.phase is not Phase.DEAL_COMPLETE:
            if m.phase is Phase.TRICK_COMPLETE:
                m.advance()
            else:
                m.auto_action(m.turn)
        m.advance()


def test_first_player_rotates_every_deal():
    """«ходить людина, якій першій роздавали … черга перед кожною роздачею міняється»"""
    m = ShantaMatch(4, rng=random.Random(5))
    firsts = []
    for _ in range(8):
        firsts.append(m.first_seat)
        assert m.turn == m.first_seat  # першим замовляє/ходить той, кому першому роздали
        while m.phase is not Phase.DEAL_COMPLETE:
            if m.phase is Phase.TRICK_COMPLETE:
                m.advance()
            else:
                m.auto_action(m.turn)
        m.advance()
    assert all((b - a) % 4 == 1 for a, b in zip(firsts, firsts[1:]))


# ───────────────────────── Замовлення ─────────────────────────

def test_bidding_example_3_4_0_forbids_2():
    """«по 9 карт: 3, 4, 0 — гравець 4 може замовити все, крім 2»"""
    m = ShantaMatch(4, rng=random.Random(1))
    m._start_deal(8)
    assert m.spec.hand_size == 9
    f = m.first_seat
    m.bid(f, 3); m.bid((f + 1) % 4, 4); m.bid((f + 2) % 4, 0)
    assert m.allowed_bids((f + 3) % 4) == [0, 1, 3, 4, 5, 6, 7, 8, 9]


# ───────────────────────── Хід у масть, козир ─────────────────────────

def test_ace_diamond_led_everyone_must_follow_diamonds():
    """«кидає А буба — всі обов'язково мають кинути тільки бубу»"""
    m = table([["AD"], ["6D", "AH", "KC"], ["9S"]], trump=H)
    play(m, 0, "AD")
    assert legal(m, 1) == {"6D"}


def test_no_diamonds_any_card():
    """«якщо буби немає — будь-яку іншу карту»"""
    m = table([["AD"], ["AH", "KC", "6S"], ["9D"]], trump=H)
    play(m, 0, "AD")
    assert legal(m, 1) == {"AH", "KC", "6S"}


def test_no_suit_can_take_with_trump():
    """«якщо не має буби, можеш забрати козирем»"""
    m = table([["AD"], ["6H"], ["KD"]], trump=H)
    play(m, 0, "AD"); play(m, 1, "6H"); play(m, 2, "KD")
    assert winner(m) == 1


def test_trump_not_mandatory():
    """«будь-яку іншу карту» — бити козирем не обов'язково"""
    m = table([["AD"], ["6H", "7C"], ["KD"]], trump=H)
    play(m, 0, "AD")
    assert legal(m, 1) == {"6H", "7C"}


def test_higher_trump_decides():
    """«порядок: масть ходу, потім козирна рішає, в кого більша»"""
    m = table([["AD"], ["6H"], ["QH"], ["KD"]], trump=H)
    play(m, 0, "AD"); play(m, 1, "6H"); play(m, 2, "QH"); play(m, 3, "KD")
    assert winner(m) == 2


# ───────────────────────── 7♠ ─────────────────────────

def test_seven_takes_even_over_trump_ace():
    """«всі кидають козирі, хтось кинув А козирний, але ти все одно можеш забрати 7 пікою»"""
    m = table([["KH"], ["AH"], ["7S"]], trump=H)
    play(m, 0, "KH"); play(m, 1, "AH"); play(m, 2, "7S", M.TAKE)
    assert winner(m) == 2


def test_lead_seven_highest_trump():
    """«назвати старший козир — всі обов'язково мусять скинути саме старший козир»"""
    m = table([["7S"], ["6H", "JH", "AD"], ["QH", "KH"]], trump=H)
    play(m, 0, "7S", M.LEAD_HIGH_TRUMP)
    assert legal(m, 1) == {"JH"}
    play(m, 1, "JH")
    assert legal(m, 2) == {"KH"}


def test_lead_seven_highest_trump_none_any_card():
    """«якщо такого козиря немає — можна кидати будь-яку карту»"""
    m = table([["7S"], ["6D", "AC"], ["QH"]], trump=H)
    play(m, 0, "7S", M.LEAD_HIGH_TRUMP)
    assert legal(m, 1) == {"6D", "AC"}


def test_lead_seven_highest_spade():
    """«старша піка — тоді всі піку скидують» (найстаршу)"""
    m = table([["7S"], ["6S", "QS", "AH"], ["AS"]], trump=H)
    play(m, 0, "7S", M.LEAD_HIGH_SUIT, S)
    assert legal(m, 1) == {"QS"}


def test_lead_seven_highest_any_suit():
    """«або старша буба, будь-яка масть — гравці зобов'язані саме це кидати»"""
    m = table([["7S"], ["6D", "JD", "AH"], ["AD"]], trump=H)
    play(m, 0, "7S", M.LEAD_HIGH_SUIT, D)
    assert legal(m, 1) == {"JD"}
    play(m, 1, "JD"); play(m, 2, "AD")
    assert winner(m) == 0  # 7♠ ходом зі «старшою» забирає


def test_lead_seven_lowest_diamond_others_play_lowest():
    """«найнижча буба — гравці обов'язково кидають найнижчу бубу або, якщо нема, будь-яку»"""
    m = table([["7S"], ["6D", "KD", "AH"], ["AC", "9H"]], trump=S)
    play(m, 0, "7S", M.LEAD_LOW_SUIT, D)
    assert legal(m, 1) == {"6D"}
    play(m, 1, "6D")
    assert legal(m, 2) == {"AC", "9H"}


def test_lead_seven_lowest_nobody_has_suit_seven_still_takes():
    """«може бути, що ні в кого немає буби — тоді той, хто зливав 7♠, все одно забирає,
    бо його найнижча буба — найвища карта на столі, якщо ніхто козиря не кинув»"""
    m = table([["7S"], ["AC"], ["KH"]], trump=S)
    play(m, 0, "7S", M.LEAD_LOW_SUIT, D); play(m, 1, "AC"); play(m, 2, "KH")
    assert winner(m) == 0


def test_lead_seven_lowest_trump_thrown_beats_it():
    """«… якщо ніхто козиря не кинув» — козир б'є злиту 7♠"""
    m = table([["7S"], ["AC"], ["6H"]], trump=H)
    play(m, 0, "7S", M.LEAD_LOW_SUIT, D); play(m, 1, "AC"); play(m, 2, "6H")
    assert winner(m) == 2


def test_lead_seven_lowest_any_card_of_suit_beats_it():
    """«ця карта стає автоматично найменшою картою цієї масті»"""
    m = table([["7S"], ["6D"], ["9C"]], trump=H)
    play(m, 0, "7S", M.LEAD_LOW_SUIT, D); play(m, 1, "6D"); play(m, 2, "9C")
    assert winner(m) == 1


@pytest.mark.parametrize("suit", list(Suit))
def test_lead_seven_lowest_any_of_four_suits(suit):
    """«можна назвати найменша буба, піка, чирва — хоч що»"""
    m = table([["7S"], ["AC"]], trump=None)
    assert any(p.seven_mode is M.LEAD_LOW_SUIT and p.declared_suit is suit for p in m.legal_plays(0))


def test_follow_seven_take():
    """«хтось інший почав — забрати 7 пікою»"""
    m = table([["7D"], ["7S", "AD"], ["KD"]], trump=H)
    play(m, 0, "7D"); play(m, 1, "7S", M.TAKE); play(m, 2, "KD")
    assert winner(m) == 1


def test_follow_seven_dump_as_lowest_diamond():
    """«гравець походив з 7 буби — я можу кинути 7♠ як найменшу бубу і не брати цю взятку»"""
    m = table([["7D"], ["7S", "AD"], ["8C"]], trump=H)
    play(m, 0, "7D"); play(m, 1, "7S", M.DUMP); play(m, 2, "8C")
    assert winner(m) == 0


def test_follow_seven_cannot_command():
    """«тут він не може спонукати гравців кидати старшу бубу, козир — нічого»"""
    m = table([["7D"], ["7S"], ["8D"]], trump=H)
    play(m, 0, "7D")
    modes = {p.seven_mode for p in m.legal_plays(1) if p.is_seven}
    assert modes == {M.TAKE, M.DUMP}
    play(m, 1, "7S", M.DUMP)
    assert legal(m, 2) == {"8D"}  # далі звичайні правила


def test_seven_effects_dont_depend_on_bid_progress():
    """«може злити 7♠ і коли не виконав замовлення (замовив 3, взяв 2)»"""
    m = table([["7D"], ["7S", "AD"], ["8D"]], trump=H)
    m.bids = [0, 3, 0]
    m.taken = [0, 2, 0]
    play(m, 0, "7D")
    assert {p.seven_mode for p in m.legal_plays(1) if p.is_seven} == {M.TAKE, M.DUMP}
    m2 = table([["7S", "6C"], ["AC"]], trump=H)
    m2.bids, m2.taken = [3, 0], [0, 0]
    assert any(p.seven_mode is M.LEAD_LOW_SUIT for p in m2.legal_plays(0))


def test_seven_trump_card_means_no_trump():
    """«якщо 7 піка випадає як козир — тоді немає козиря, грається безкозирка»"""
    for seed in range(3000):
        m = ShantaMatch(4, rng=random.Random(seed))
        if m.trump_card == Card.parse("7S"):
            assert m.trump is None
            return
    pytest.fail("seed not found")


# ───────────────────────── Очки ─────────────────────────

@pytest.mark.parametrize("bid,taken,points", [
    (0, 0, 5),     # «замовлений 0 і виконаний 0 — 5 очок»
    (1, 1, 10),    # «1 і 1 — 10»
    (2, 2, 20),    # «2 і 2 — 20»
    (4, 4, 40),    # «4 і 4 — 40»
    (4, 3, -10),   # «загадано 4, взято 3 = −10»
    (3, 1, -20),   # «загадано 3, взято 1 = −20»
    (3, 4, 4),     # «загадано 3, взято 4 — +4»
    (1, 7, 7),     # «загадано 1, взято 7 — +7»
])
def test_scoring_examples(bid, taken, points):
    assert score_bid(bid, taken) == points


def test_plus_scoring():
    """«плюса: за кожну взяту +10, не взяв жодної — −50»"""
    assert [score_plus(t) for t in (0, 1, 3)] == [-50, 10, 30]


def test_minus_scoring():
    """«мінуса: за кожну взяту −10, не взяв жодної — +50»"""
    assert [score_minus(t) for t in (0, 1, 3)] == [50, -10, -30]


@pytest.mark.parametrize("bid,taken,points", [(3, 3, 60), (3, 1, -40), (3, 4, 8), (0, 0, 10)])
def test_dark_doubles_everything(bid, taken, points):
    """«тьомка ×2: 3 і 3 — не +30, а +60; так само в іншу сторону і з перебором»"""
    assert score_bid(bid, taken, multiplier=2) == points


# ───────────────────────── Режими ─────────────────────────

def test_mode_order_after_standard():
    """«після стандарту: безкозирка, плюса, мінуса, тьомка»"""
    modes = []
    for d in deal_schedule(MatchConfig(), 4):
        if not modes or modes[-1] != d.mode:
            modes.append(d.mode)
    assert modes == [ModeType.STANDARD, ModeType.NO_TRUMP, ModeType.PLUS, ModeType.MINUS, ModeType.DARK]


def test_no_trump_all_cards_dealt_no_trump():
    """«безкозирка: всі карти здаються і немає козиря»"""
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.NO_TRUMP]), rng=random.Random(2))
    assert m.trump is None and m.spec.hand_size == 9 and sum(len(h) for h in m.hands) == 36
    assert m.phase is Phase.BIDDING


@pytest.mark.parametrize("mode", [ModeType.PLUS, ModeType.MINUS])
def test_plus_minus_no_bidding(mode):
    """«плюса/мінуса: не треба замовляти»"""
    m = ShantaMatch(4, MatchConfig(modes=[mode]), rng=random.Random(2))
    assert m.phase is Phase.PLAYING


def test_dark_bids_blind_before_seeing_cards():
    """«тьомка: наосліп загадують ще перед роздачею»"""
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.DARK]), rng=random.Random(2))
    assert m.phase is Phase.BIDDING
    v = m.view(m.turn)
    assert v["hand_hidden"] and v["hand"] == [] and v["trump"] is None


def test_full_match_dark_scored_double_end_to_end():
    """Наскрізно: у тьомці очки в історії = стандартні × 2."""
    rng = random.Random(9)
    m = ShantaMatch(3, MatchConfig(modes=[ModeType.DARK]), rng=rng)
    while m.phase is not Phase.FINISHED:
        if m.phase in (Phase.TRICK_COMPLETE, Phase.DEAL_COMPLETE):
            m.advance()
        else:
            m.auto_action(m.turn)
    for r in m.history[0]["results"]:
        assert r["points"] == 2 * score_bid(r["bid"], r["taken"])
