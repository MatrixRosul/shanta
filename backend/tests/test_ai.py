"""AI foundation: action space, observation (no leaks), card-counting probabilities, env, bots."""

from __future__ import annotations

import itertools
import random

import numpy as np
import pytest

from ai import knowledge as K
from ai.arena import run as arena_run
from ai.bots import NoviceBot, PlayerBot, ProBot, ProParams, make_bot
from ai.env import DealEnv, VecEnv
from ai.knowledge import DECK, SUIT_MASK, Knowledge, cards_of, infer, mask_of
from ai.obs import (
    N_ACTIONS,
    OBS_SIZE,
    OBS_SIZE_BASE,
    action_mask,
    apply_action,
    encode,
    from_action,
    legal_actions,
    to_action,
)
from ai.rewards import components, deal_rewards, load_weights
from ai.sim import clone
from engine.cards import Suit
from games.shanta.match import MatchConfig, ModeType, Phase, ShantaMatch
from games.shanta.trick import SEVEN_OF_SPADES, Play, SevenMode, legal_plays, trick_winner


def random_state(seed: int, max_steps: int = 60) -> ShantaMatch:
    """A random reachable mid-deal state (any mode, 2–6 players, any hand size of the schedule)."""
    r = random.Random(seed)
    n = r.randint(2, 6)
    m = ShantaMatch(n, MatchConfig(modes=[r.choice(list(ModeType))]), rng=random.Random(seed + 17))
    idx = r.randrange(len(m.schedule))
    if idx:
        m._start_deal(idx)
    for _ in range(r.randrange(max_steps)):
        if m.phase is Phase.TRICK_COMPLETE:
            if r.random() < 0.05:
                break  # also test the pause state
            m.advance()
            continue
        if m.phase not in (Phase.BIDDING, Phase.PLAYING):
            break
        s = m.turn
        acts = legal_actions(m, s)
        apply_action(m, s, r.choice(acts))
    return m


def states(count: int):
    for seed in range(count):
        m = random_state(seed)
        if m.turn is not None:
            yield m


# ------------------------------------------------------------------ engine helper


def test_deal_plays_records_table_history():
    m = ShantaMatch(3, MatchConfig(modes=[ModeType.PLUS]), rng=random.Random(5))
    seen = []
    while m.phase is not Phase.DEAL_COMPLETE:
        if m.phase is Phase.TRICK_COMPLETE:
            m.advance()
            continue
        p = m.legal_plays(m.turn)[0]
        seen.append(p)
        m.play(m.turn, p.card, p.seven_mode, p.declared_suit)
        assert m.deal_plays == seen
    m.advance()
    assert m.deal_plays == []


# ------------------------------------------------------------------ actions


def test_mask_matches_engine_and_roundtrip():
    checked = 0
    for m in states(4500):
        s = m.turn
        mask = action_mask(m, s)
        bids = m.allowed_bids(s)
        if bids is not None:
            assert set(np.flatnonzero(mask)) == set(bids)
            for b in bids:
                assert from_action(to_action(b), m, s) == b
        else:
            plays = m.legal_plays(s)
            assert set(np.flatnonzero(mask)) == {to_action(p) for p in plays}
            assert len({to_action(p) for p in plays}) == len(plays)  # injective
            for p in plays:
                assert from_action(to_action(p), m, s) == p
        # nobody else may act
        for o in range(m.n):
            if o != s:
                assert not action_mask(m, o).any()
        checked += 1
    assert checked > 2000


def test_action_space_is_complete():
    seen = set()
    for c in DECK:
        if c != SEVEN_OF_SPADES:
            seen.add(to_action(Play(0, c)))
    seen.add(to_action(Play(0, SEVEN_OF_SPADES, SevenMode.LEAD_HIGH_TRUMP)))
    for s in Suit:
        seen.add(to_action(Play(0, SEVEN_OF_SPADES, SevenMode.LEAD_HIGH_SUIT, s)))
        seen.add(to_action(Play(0, SEVEN_OF_SPADES, SevenMode.LEAD_LOW_SUIT, s)))
    seen.add(to_action(Play(0, SEVEN_OF_SPADES, SevenMode.TAKE)))
    seen.add(to_action(Play(0, SEVEN_OF_SPADES, SevenMode.DUMP)))
    seen |= set(range(19))
    assert seen == set(range(N_ACTIONS))


# ------------------------------------------------------------------ observation


def _rehide(m: ShantaMatch, seat: int, rng: random.Random) -> ShantaMatch:
    """Same public info and my hand, different hidden cards (opponents + undealt deck)."""
    k = infer(m, seat)
    hands = k.sample_hands(rng)
    assert hands is not None
    w = clone(m, hands)
    w.history = m.history
    return w


def test_observation_has_no_hidden_information():
    rng = random.Random(3)
    differs = 0
    for m in itertools.islice(states(1500), 400):
        for seat in range(m.n):
            w = _rehide(m, seat, rng)
            if any(sorted(w.hands[o]) != sorted(m.hands[o]) for o in range(m.n) if o != seat):
                differs += 1
            for kn in (False, True):
                assert np.array_equal(encode(m, seat, kn), encode(w, seat, kn))
    assert differs > 300


def test_observation_shape_and_hidden_hand_in_dark():
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.DARK]), rng=random.Random(1))
    assert m.phase is Phase.BIDDING
    v = encode(m, m.turn)
    assert v.shape == (OBS_SIZE,) and v.dtype == np.float32
    assert encode(m, m.turn, knowledge=False).shape == (OBS_SIZE_BASE,)
    from ai.obs import LAYOUT

    off, size = LAYOUT["hand"]
    assert not v[off:off + size].any()
    off, size = LAYOUT["trump_card"]
    assert not v[off:off + size].any()


# ------------------------------------------------------------------ knowledge / probabilities


def _brute_assignments(k: Knowledge):
    """All assignments of unseen cards to (opponents..., deck) honouring counts and forbidden."""
    pool = cards_of(k.unseen)
    locs = k.opponents

    def rec(i, remaining):
        if i == len(locs):
            yield {}
            return
        o = locs[i]
        allowed = [c for c in remaining if not (k.forbidden[o] >> K.CARD_INDEX[c] & 1)]
        for combo in itertools.combinations(allowed, k.counts[o]):
            rest = [c for c in remaining if c not in combo]
            for tail in rec(i + 1, rest):
                yield {o: list(combo), **tail}

    return list(rec(0, pool))


def _tiny(seed: int, n: int, trick_len: int) -> Knowledge | None:
    """A small random card-counting situation for seat 0 with few unseen cards."""
    r = random.Random(seed)
    trump = r.choice([None, *Suit])
    deck = DECK[:]
    r.shuffle(deck)
    my = deck[:3]
    unseen = deck[3:3 + r.randint(5, 8)]
    trick_cards = deck[12:12 + trick_len]
    opp = list(range(1, n))
    counts = [len(my)] + [0] * (n - 1)
    left = len(unseen)
    for o in opp:
        c = r.randint(1, max(1, left // len(opp)))
        counts[o] = c
        left -= c
    forbidden = [0] * n
    for o in opp:
        if r.random() < 0.5:
            forbidden[o] = SUIT_MASK[r.randrange(4)]
    # trick: other seats already played, the leader being the first of them
    leaders = list(range(n - trick_len, n)) if trick_len else []
    trick = [Play(s, c) for s, c in zip(leaders, trick_cards)]
    if SEVEN_OF_SPADES in trick_cards or (SEVEN_OF_SPADES in my and trick_len):
        return None
    k = Knowledge(
        seat=0, n=n, trump=trump, trump_hidden=False, my_hand=my, my_mask=mask_of(my),
        played_by=[0] * n, played=mask_of(trick_cards), out_of_play=0, trump_card_dealt=False,
        unseen=mask_of(unseen), forbidden=forbidden, voids=[[False] * 4 for _ in range(n)],
        counts=counts, deck_rest=left, trick=trick, turn=0, phase=Phase.PLAYING,
    )
    if not _brute_assignments(k):
        return None
    return k


def _beats_if_able(world: dict, k: Knowledge, play: Play) -> bool:
    """Does any opponent still to act have a legal card that takes the trick from me?"""
    trick = k.trick + [play]
    if trick[trick_winner(trick, k.trump)].player != k.seat:
        return True
    rest = k.n - len(trick)
    for i in range(1, rest + 1):
        o = (k.seat + i) % k.n
        for q in legal_plays(world[o], trick, k.trump, o):
            t2 = trick + [q]
            if t2[trick_winner(t2, k.trump)].player == o:
                return True
    return False


def test_hold_probs_exact_for_single_opponent_and_close_otherwise():
    for seed in range(150):
        n = 2 if seed % 2 else 3
        k = _tiny(seed, n, 0)
        if k is None:
            continue
        worlds = _brute_assignments(k)
        hp = k.hold_probs()
        for o in k.opponents:
            for c in cards_of(k.unseen):
                exact = sum(c in w[o] for w in worlds) / len(worlds)
                tol = 1e-3 if n == 2 else 0.12
                assert abs(hp[K.CARD_INDEX[c], o] - exact) <= tol, (seed, o, c)
            # P(holds none of a suit) — hypergeometric with void constraints
            if n == 2:
                for si in range(4):
                    exact = sum(not (mask_of(w[o]) & SUIT_MASK[si]) for w in worlds) / len(worlds)
                    assert abs(k.p_none(o, SUIT_MASK[si]) - exact) < 1e-9


def test_p_win_matches_brute_force():
    exact_cases = approx_cases = 0
    errs = []
    for seed in range(400):
        n = 2 + seed % 2
        trick_len = (seed // 2) % n  # 0..n-1 cards already on the table
        k = _tiny(seed, n, trick_len)
        if k is None:
            continue
        worlds = _brute_assignments(k)
        legal = legal_plays(k.my_hand, k.trick, k.trump, 0)
        for p in legal:
            if p.is_seven:
                continue
            truth = sum(not _beats_if_able(w, k, p) for w in worlds) / len(worlds)
            est = k.p_win(p)
            remaining = [(k.seat + i) % n for i in range(1, n - len(k.trick))]
            others_free = all(not (k.forbidden[o] & k.unseen) for o in k.opponents if o not in remaining)
            if len(remaining) <= 1 and others_free:
                assert abs(est - truth) < 1e-9, (seed, p)
                exact_cases += 1
            else:
                errs.append(abs(est - truth))
                approx_cases += 1
    assert exact_cases > 100 and approx_cases > 20
    # several opponents to act / correlated constraints: independence approximation, tiny pools
    assert sum(errs) / len(errs) < 0.08 and max(errs) < 0.4


def test_p_trumped_matches_brute_force_single_opponent():
    done = 0
    for seed in range(200):
        k = _tiny(seed, 2, 0)
        if k is None or k.trump is None:
            continue
        worlds = _brute_assignments(k)
        ts = K.SUIT_INDEX[k.trump]
        for si in range(4):
            if si == ts:
                assert k.p_trumped(si) == 0
                continue
            truth = sum(
                (not (mask_of(w[1]) & SUIT_MASK[si])) and bool(mask_of(w[1]) & SUIT_MASK[ts]) for w in worlds
            ) / len(worlds)
            assert abs(k.p_trumped(si) - truth) < 1e-9
            done += 1
    assert done > 50


def test_knowledge_constraints_hold_in_real_games():
    rng = random.Random(0)
    for m in itertools.islice(states(800), 300):
        for seat in range(m.n):
            k = infer(m, seat)
            locs = k.opponents + ([seat] if not k.my_hand else [])
            assert sum(k.counts[o] for o in locs) + k.deck_rest == k.unseen.bit_count()
            for o in k.opponents:
                assert not (mask_of(m.hands[o]) & k.forbidden[o])
                assert not (mask_of(m.hands[o]) & ~k.unseen)  # real cards are among the unseen
            hp = k.hold_probs()
            for o in k.opponents:
                assert abs(hp[:, o].sum() - k.counts[o]) < 1e-3
            hands = k.sample_hands(rng)
            for o in k.opponents:
                assert len(hands[o]) == k.counts[o]
                assert not (mask_of(hands[o]) & k.forbidden[o])


# ------------------------------------------------------------------ rewards / env


def test_rewards_components_and_weights():
    deal = {"results": [
        {"seat": 0, "bid": 2, "taken": 2, "points": 20},
        {"seat": 1, "bid": 1, "taken": 3, "points": 3},
        {"seat": 2, "bid": 0, "taken": 0, "points": 5},
    ]}
    comp = components(deal)
    assert comp[0] == {"points": 2.0, "exact_bonus": 1.0, "miss_penalty": 0.0, "relative": (20 - 4) / 10}
    assert comp[1]["miss_penalty"] == -2
    assert deal_rewards(deal, load_weights()) == [2.0, 0.3, 0.5]
    w = {"points": 0, "exact_bonus": 1, "miss_penalty": 0.5, "relative": 0}
    assert deal_rewards(deal, w) == [1.0, -1.0, 1.0]


def test_env_plays_random_deals_to_the_end():
    env = DealEnv(seed=1)
    rng = np.random.default_rng(0)
    for _ in range(60):
        env.reset()
        while not env.done:
            seat, obs, mask = env.observe()
            assert obs.shape == (env.obs_size,) and mask.any()
            env.step(rng.choice(np.flatnonzero(mask)))
        assert len(env.points) == env.match.n and len(env.rewards) == env.match.n
        assert env.rewards == [p / 10 for p in env.points]


def test_vec_env():
    v = VecEnv(8, seed=2, knowledge=False)
    finished = 0
    rng = np.random.default_rng(1)
    for _ in range(400):
        seats, obs, mask = v.observe()
        assert obs.shape == (8, v.size) and mask.shape == (8, N_ACTIONS)
        acts = [rng.choice(np.flatnonzero(mk)) for mk in mask]
        finished += len(v.step(acts))
    assert finished > 0


# ------------------------------------------------------------------ bots


@pytest.mark.parametrize("bot", [NoviceBot(), PlayerBot()])
def test_heuristic_bots_always_legal(bot):
    rng = random.Random(0)
    for m in itertools.islice(states(1500), 800):
        a = bot.choose(m, m.turn, rng)
        assert a in legal_actions(m, m.turn)


def test_pro_legal_and_blind_to_hidden_cards():
    pro = ProBot(ProParams(worlds=4, min_worlds=4, time_budget=1e9))
    rng = random.Random(9)
    for m in itertools.islice(states(400), 25):
        s = m.turn
        a = pro.choose(m, s, random.Random(1))
        assert a in legal_actions(m, s)
        w = _rehide(m, s, rng)
        assert pro.choose(w, s, random.Random(1)) == a


def test_explain_is_human_readable():
    m = ShantaMatch(4, MatchConfig(modes=[ModeType.STANDARD]), rng=random.Random(3))
    m._start_deal(8)
    text = PlayerBot().explain(m, m.turn)
    assert "замовляю" in text
    assert "розклад" in ProBot(ProParams(worlds=3, min_worlds=3)).explain(m, m.turn)


def test_make_bot_specs():
    assert isinstance(make_bot("pro:worlds=5/use_constraints=0"), ProBot)
    assert make_bot("pro:worlds=5/use_constraints=0").p.use_constraints is False
    assert make_bot("player:scale=1.5").p.scale == 1.5


def test_arena_smoke():
    rep = arena_run(["novice", "player"], games=2, players=3, modes="all", unit="deal", workers=1)
    assert "player" in rep.table()


def test_pro_search_hooks_for_master():
    """«Майстер» will plug a network in as rollout policy / prior / value; the hooks must work."""
    calls = {"prior": 0, "value": 0}

    def prior(match, seat, acts):
        calls["prior"] += 1
        return {a: -i for i, a in enumerate(acts)}

    def value(match, seat):
        calls["value"] += 1
        return 0.0

    pro = ProBot(ProParams(worlds=2, min_worlds=2, top_k=2, rollout_plays=3), rollout=NoviceBot(),
                 prior_fn=prior, value_fn=value)
    rng = random.Random(4)
    for m in itertools.islice(states(300), 15):
        assert pro.choose(m, m.turn, rng) in legal_actions(m, m.turn)
    assert calls["value"] > 0
