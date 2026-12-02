"""Tests for docs/rules/shanta.md sections 5, 6, 7."""

import pytest

from engine.cards import Card, Suit, cards, full_deck
from games.shanta.scoring import allowed_bids, forbidden_bid, score_bid, score_minus, score_plus
from games.shanta.trick import (
    IllegalPlay,
    Play,
    SevenMode as M,
    legal_plays,
    trick_winner,
    validate_play,
)

H, D, C, S = Suit.HEARTS, Suit.DIAMONDS, Suit.CLUBS, Suit.SPADES


def P(player, code, mode=None, suit=None):
    return Play(player, Card.parse(code), mode, suit)


def legal_codes(hand, trick, trump):
    return sorted({p.card.code for p in legal_plays(cards(*hand), trick, trump)})


# ---------- deck ----------

def test_deck_has_36_unique_cards():
    deck = full_deck()
    assert len(deck) == 36 and len(set(deck)) == 36


# ---------- 6.1 regular rules ----------

def test_must_follow_led_suit():
    trick = [P(0, "AD")]
    assert legal_codes(["6D", "KD", "AH", "9C"], trick, H) == ["6D", "KD"]


def test_void_in_suit_can_play_anything_trump_not_mandatory():
    trick = [P(0, "AD")]
    assert legal_codes(["6H", "9C"], trick, H) == ["6H", "9C"]


def test_highest_of_led_suit_wins_without_trumps():
    trick = [P(0, "9D"), P(1, "KD"), P(2, "AC"), P(3, "6D")]
    assert trick_winner(trick, H) == 1


def test_trump_beats_led_suit():
    trick = [P(0, "AD"), P(1, "6H"), P(2, "KD")]
    assert trick_winner(trick, H) == 1


def test_highest_trump_wins():
    trick = [P(0, "AD"), P(1, "6H"), P(2, "10H"), P(3, "QD")]
    assert trick_winner(trick, H) == 2


def test_no_trump_mode():
    trick = [P(0, "9D"), P(1, "AH"), P(2, "10D")]
    assert trick_winner(trick, None) == 2


# ---------- 6.2 7♠ is a joker ----------

def test_seven_playable_even_when_holding_led_suit():
    plays = legal_plays(cards("6D", "7S"), [P(0, "AD")], H)
    modes = {(p.card.code, p.seven_mode) for p in plays}
    assert modes == {("6D", None), ("7S", M.TAKE), ("7S", M.DUMP)}


def test_seven_does_not_count_as_spade_for_following():
    # led spade, my only spade is 7♠ -> I'm void, may play anything
    assert legal_codes(["7S", "AH", "9C"], [P(0, "KS")], D) == ["7S", "9C", "AH"]


# ---------- 6.4 7♠ in someone else's trick ----------

def test_seven_take_beats_trump_ace():
    trick = [P(0, "AD"), P(1, "AH"), P(2, "7S", M.TAKE), P(3, "KH")]
    assert trick_winner(trick, H) == 2


def test_seven_dump_is_lowest_of_led_suit():
    trick = [P(0, "7D"), P(1, "7S", M.DUMP), P(2, "6D")]
    assert trick_winner(trick, H) == 0


def test_seven_dump_still_loses_to_trump():
    trick = [P(0, "7D"), P(1, "7S", M.DUMP), P(2, "6H")]
    assert trick_winner(trick, H) == 2


def test_after_dump_others_follow_normally():
    trick = [P(0, "7D"), P(1, "7S", M.DUMP)]
    assert legal_codes(["6D", "AD", "KH"], trick, H) == ["6D", "AD"]


def test_dump_when_led_suit_is_trump_is_lowest_trump():
    trick = [P(0, "6H"), P(1, "7S", M.DUMP)]
    assert trick_winner(trick, H) == 0


# ---------- 6.3 7♠ leads ----------

def test_lead_options_with_trump():
    plays = legal_plays(cards("7S"), [], H)
    assert len(plays) == 1 + 4 + 4  # high trump + high/low for each suit


def test_lead_high_trump_unavailable_in_no_trump():
    plays = legal_plays(cards("7S"), [], None)
    assert all(p.seven_mode is not M.LEAD_HIGH_TRUMP for p in plays)


def test_high_trump_forces_highest_trump():
    trick = [P(0, "7S", M.LEAD_HIGH_TRUMP)]
    assert legal_codes(["6H", "QH", "AD"], trick, H) == ["QH"]


def test_high_trump_without_trumps_anything():
    trick = [P(0, "7S", M.LEAD_HIGH_TRUMP)]
    assert legal_codes(["6D", "AC"], trick, H) == ["6D", "AC"]


def test_high_trump_seven_wins():
    trick = [P(0, "7S", M.LEAD_HIGH_TRUMP), P(1, "AH"), P(2, "KH")]
    assert trick_winner(trick, H) == 0


def test_high_suit_forces_highest_of_suit():
    trick = [P(0, "7S", M.LEAD_HIGH_SUIT, D)]
    assert legal_codes(["6D", "JD", "AH"], trick, H) == ["JD"]


def test_high_suit_seven_wins_even_against_trump():
    trick = [P(0, "7S", M.LEAD_HIGH_SUIT, D), P(1, "AD"), P(2, "AH")]
    assert trick_winner(trick, H) == 0


def test_low_suit_forces_lowest_of_suit():
    trick = [P(0, "7S", M.LEAD_LOW_SUIT, D)]
    assert legal_codes(["6D", "JD", "AH"], trick, H) == ["6D"]


def test_low_suit_seven_loses_to_any_card_of_suit():
    trick = [P(0, "7S", M.LEAD_LOW_SUIT, D), P(1, "6D"), P(2, "9C")]
    assert trick_winner(trick, H) == 1


def test_low_suit_nobody_has_suit_seven_wins():
    trick = [P(0, "7S", M.LEAD_LOW_SUIT, D), P(1, "AC"), P(2, "KS")]
    assert trick_winner(trick, H) == 0


def test_low_suit_trump_beats_seven():
    trick = [P(0, "7S", M.LEAD_LOW_SUIT, D), P(1, "6H"), P(2, "AC")]
    assert trick_winner(trick, H) == 1


def test_low_suit_declared_trump_seven_is_lowest_trump():
    trick = [P(0, "7S", M.LEAD_LOW_SUIT, H), P(1, "6H")]
    assert trick_winner(trick, H) == 1


def test_validate_rejects_illegal():
    with pytest.raises(IllegalPlay):
        validate_play(P(1, "AH"), cards("6D", "AH"), [P(0, "KD")], H)
    with pytest.raises(IllegalPlay):
        validate_play(P(1, "AS"), cards("6D"), [P(0, "KD")], H)


# ---------- 5 bidding ----------

def test_last_bidder_cannot_close_sum():
    assert forbidden_bid([3, 4, 0], hand_size=9, players=4) == 2
    assert 2 not in allowed_bids([3, 4, 0], 9, 4)


def test_non_last_bidder_unrestricted():
    assert forbidden_bid([3, 4], 9, 4) is None


def test_no_restriction_if_already_over():
    assert forbidden_bid([5, 5, 0], 9, 4) is None


# ---------- 7 scoring ----------

@pytest.mark.parametrize(
    "bid,taken,points",
    [(0, 0, 5), (1, 1, 10), (3, 3, 30), (4, 3, -10), (3, 1, -20), (3, 4, 4), (1, 7, 7), (0, 2, 2)],
)
def test_standard_scoring(bid, taken, points):
    assert score_bid(bid, taken) == points


@pytest.mark.parametrize("bid,taken,points", [(0, 0, 10), (2, 2, 40), (3, 1, -40), (3, 4, 8)])
def test_dark_scoring(bid, taken, points):
    assert score_bid(bid, taken, multiplier=2) == points


def test_plus_minus():
    assert score_plus(0) == -50 and score_plus(3) == 30
    assert score_minus(0) == 50 and score_minus(3) == -30
