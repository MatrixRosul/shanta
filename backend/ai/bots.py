"""Bots with a common interface: `bot.choose(match, seat, rng) -> action index` (see ai/obs.py).

Levels (docs/ai.md §4):
  novice  «Новачок» — the original games/shanta/bot.py heuristic, wrapped.
  player  «Гравець» — card counting + probabilities (ai/knowledge.py) driven heuristics.
  pro     «Профі»   — determinized Monte-Carlo: samples hidden hands consistent with public info,
                      rolls every candidate action out to the end of the deal with `player`.
"""

from __future__ import annotations

import random
import time
from dataclasses import dataclass

from ai.knowledge import (
    DECK,
    SUIT_INDEX,
    SUIT_MASK,
    SUITS,
    Knowledge,
    _ABOVE,
    infer,
    tricks_left,
    wants_more,
)
from ai.obs import apply_action, from_action, legal_actions, to_action
from ai.sim import clone
from engine.cards import Card
from games.shanta import bot as novice_bot
from games.shanta.match import Phase, ShantaMatch
from games.shanta.scoring import score_bid
from games.shanta.trick import SEVEN_OF_SPADES, Play, SevenMode, trick_winner


class Bot:
    name = "bot"

    def choose(self, match: ShantaMatch, seat: int, rng: random.Random) -> int:
        raise NotImplementedError

    def explain(self, match: ShantaMatch, seat: int, rng: random.Random | None = None) -> str:
        return ""

    def act(self, match: ShantaMatch, seat: int, rng: random.Random) -> None:
        apply_action(match, seat, self.choose(match, seat, rng))


# ====================================================================== novice


class _Capture:
    """Proxy that lets the legacy bot_action() run without mutating the match."""

    def __init__(self, match: ShantaMatch):
        self._m = match
        self.action: int | None = None

    def __getattr__(self, name):
        return getattr(self._m, name)

    def bid(self, seat, value):
        self.action = to_action(value)

    def play(self, seat, card, seven_mode=None, declared_suit=None):
        self.action = to_action(Play(seat, card, seven_mode, declared_suit))


class NoviceBot(Bot):
    name = "novice"

    def choose(self, match, seat, rng):
        cap = _Capture(match)
        novice_bot.bot_action(cap, seat, rng)  # type: ignore[arg-type]
        assert cap.action is not None
        return cap.action


# ====================================================================== player

def poisson_binomial(ps: list[float]) -> list[float]:
    dist = [1.0]
    for p in ps:
        nxt = [0.0] * (len(dist) + 1)
        for t, q in enumerate(dist):
            nxt[t] += q * (1 - p)
            nxt[t + 1] += q * p
        dist = nxt
    return dist


@dataclass
class PlayerParams:
    # bidding model
    lead_weight: float = 1.0  # weight of P(win if led) per card
    low_trump_ruff: float = 0.35  # extra value of a small trump per short side suit
    scale: float = 1.9
    others_pressure: float = 0.25  # shrink estimate when earlier bids already claim many tricks
    overshoot_soft: float = 0.35  # chance to dodge an unwanted extra trick (bid choice model)
    dark_bid_cap: int = 99
    long_nt: float = 0.0  # extra tricks per card beyond `long_from` in a side suit, no trump
    long_tr: float = 0.0  # … same with a trump suit
    long_from: int = 3
    lead_min: float = 0.45  # lead my best card only if P(wins) ≥ this, else lead low from a short suit
    lead_slack: float = 0.08  # among near-best leads prefer cheap non-trumps


class PlayerBot(Bot):
    """«Гравець»: card counting + per-card win probabilities."""

    name = "player"

    def __init__(self, params: PlayerParams | None = None):
        self.p = params or PlayerParams()
        self._last_reason = ""

    # ------------------------------------------------------------------ bidding

    def card_values(self, k: Knowledge, h: int) -> list[tuple[Card, float]]:
        vals = []
        trump_si = SUIT_INDEX[k.trump] if k.trump is not None else None
        hand = k.my_hand
        for c in hand:
            if c == SEVEN_OF_SPADES:
                vals.append((c, 1.0))
                continue
            vals.append((c, self.p.lead_weight * k.p_card_wins(c, as_lead=True)))
        if trump_si is not None:
            # ruffing potential: small trumps win when I run out of a side suit
            sorted((c for c in hand if c.suit is k.trump and c != SEVEN_OF_SPADES), key=lambda c: c.rank)
            short = 0
            for si in range(4):
                if si == trump_si:
                    continue
                cnt = sum(1 for c in hand if SUIT_INDEX[c.suit] == si and c != SEVEN_OF_SPADES)
                if cnt <= 1 and h >= 3:
                    short += 2 - cnt
            for i, c in enumerate(vals):
                card, v = c
                if card.suit is k.trump and card != SEVEN_OF_SPADES and v < 0.6 and short > 0:
                    bonus = self.p.low_trump_ruff * (1 - v)
                    vals[i] = (card, min(1.0, v + bonus))
                    short -= 1
        return vals

    def bid_distribution(self, match: ShantaMatch, seat: int, k: Knowledge) -> tuple[list[float], float, list]:
        h = match.spec.hand_size
        n = match.n
        if not k.my_hand:  # dark: every card is ~1/n
            ps = [1.0 / n] * h
            return poisson_binomial(ps), sum(ps), []
        vals = self.card_values(k, h)
        ps = [min(0.98, v * self.p.scale) for _, v in vals]
        w = self.p.long_nt if k.trump is None else self.p.long_tr
        if w > 0:
            for si in range(4):
                if k.trump is not None and SUIT_INDEX[k.trump] == si:
                    continue
                cnt = sum(1 for c in k.my_hand if SUIT_INDEX[c.suit] == si and c != SEVEN_OF_SPADES)
                extra = max(0, cnt - self.p.long_from)
                ps += [w] * extra
        exp = sum(ps)
        prev = [b for b in match.bids if b is not None]
        if prev:
            # others claim tricks: if their bids + my estimate exceed the hand, someone is wrong
            claimed = sum(prev) * (n - 1) / max(1, len(prev))
            excess = exp + claimed - h
            if excess > 0:
                f = max(0.6, 1 - self.p.others_pressure * excess / max(1.0, exp))
                ps = [p * f for p in ps]
                exp = sum(ps)
        return poisson_binomial(ps), exp, vals

    def choose_bid(self, match: ShantaMatch, seat: int, allowed: list[int]) -> int:
        k = infer(match, seat)
        dist, exp, vals = self.bid_distribution(match, seat, k)
        soft = self.p.overshoot_soft
        best, best_v = allowed[0], -1e9
        for b in allowed:
            if k.my_hand == [] and b > self.p.dark_bid_cap:
                continue
            v = 0.0
            for t, q in enumerate(dist):
                if t > b:
                    # can sometimes dodge one extra trick
                    v += q * (soft * score_bid(b, t - 1) + (1 - soft) * score_bid(b, t))
                else:
                    v += q * score_bid(b, t)
            if v > best_v:
                best, best_v = b, v
        tops = sorted(vals, key=lambda x: -x[1])[:3]
        parts = []
        if k.trump is not None:
            parts.append(f"козирів поза рукою {k.trumps_out()}")
        parts += [f"P({c} бере) = {v:.2f}" for c, v in tops]
        self._last_reason = "; ".join(parts) + f"; очікую {exp:.1f} взятки → замовляю {best}"
        return best

    # ------------------------------------------------------------------ play

    def _wins_now(self, match: ShantaMatch, seat: int, p: Play) -> bool:
        t = match.trick + [p]
        return t[trick_winner(t, match.trump)].player == seat

    def choose_play(self, match: ShantaMatch, seat: int, legal: list[Play], k: Knowledge) -> Play:
        if len(legal) == 1:
            self._last_reason = "єдиний можливий хід"
            return legal[0]
        need = wants_more(match, seat)
        left = tricks_left(match)
        mode = match.spec.mode
        want = need > 0 or (need < 0 and mode.has_bidding)
        trump = match.trump
        leading = not match.trick
        regular = [p for p in legal if not p.is_seven]
        sevens = {p.seven_mode: p for p in legal if p.is_seven}
        is_trump = lambda c: trump is not None and c.suit is trump  # noqa: E731

        if want:
            must_all = need >= left and need > 0
            if leading:
                scored = [(k.p_win(p), p) for p in regular]
                if must_all or (sevens and (not scored or max(s for s, _ in scored) < 0.3) and need > self._future(k, regular)):
                    if sevens:
                        self._last_reason = "потрібна кожна взятка → 7♠"
                        return self._seven_lead_take(k, sevens)
                if scored:
                    best = max(s for s, _ in scored)
                    if best >= self.p.lead_min:
                        cands = [p for s, p in scored if s >= best - self.p.lead_slack]
                        p = min(cands, key=lambda p: (is_trump(p.card), p.card.rank))
                        self._last_reason = f"заходжу {p.card}: P(бере) = {best:.2f}"
                        return p
                    # nothing strong: lead low from the shortest side suit (create voids for ruffs)
                    p = self._low_from_short(k, regular, trump)
                    self._last_reason = f"сильних карт нема (макс P = {best:.2f}) → віддаю {p.card}"
                    return p
                return next(iter(sevens.values()))
            # following
            last = len(match.trick) == match.n - 1
            winners = [p for p in regular if self._wins_now(match, seat, p)]
            if winners:
                if last:
                    p = min(winners, key=lambda p: (is_trump(p.card), p.card.rank))
                    self._last_reason = f"я останній: беру найменшою {p.card}"
                    return p
                scored = [(k.p_win(p), p) for p in winners]
                best = max(s for s, _ in scored)
                cands = [p for s, p in scored if s >= best - 0.1]
                p = min(cands, key=lambda p: (is_trump(p.card), p.card.rank))
                if best >= 0.3 or SevenMode.TAKE not in sevens:
                    self._last_reason = f"б'ю {p.card}: P(бере) = {best:.2f}"
                    return p
            if SevenMode.TAKE in sevens and (must_all or need > self._future(k, regular) - 0.3):
                self._last_reason = "не перебити звичайною — забираю 7♠"
                return sevens[SevenMode.TAKE]
            if regular:
                p = self._cheapest(k, regular, trump)
                self._last_reason = f"не беру — скидаю {p.card}"
                return p
            return sevens.get(SevenMode.TAKE) or legal[0]

        # ---------------- avoid tricks
        if leading:
            if regular:
                scored = [(k.p_win(p), p) for p in regular]
                lo = min(s for s, _ in scored)
                cands = [p for s, p in scored if s <= lo + 0.03]
                p = min(cands, key=lambda p: (is_trump(p.card), p.card.rank))
                self._last_reason = f"не хочу брати — заходжу {p.card}: P(бере) = {lo:.2f}"
                return p
            lows = [p for p in legal if p.seven_mode is SevenMode.LEAD_LOW_SUIT]
            p = min(lows, key=lambda p: k.p_win(p))
            return p
        losers = [p for p in regular if not self._wins_now(match, seat, p)]
        if losers:
            # get rid of the most dangerous card that safely loses
            p = max(losers, key=lambda p: (self._danger(k, p.card), p.card.rank))
            self._last_reason = f"скидаю небезпечну {p.card}, що не бере"
            return p
        if SevenMode.DUMP in sevens:
            self._last_reason = "усе б'є — скидаю 7♠"
            return sevens[SevenMode.DUMP]
        last = len(match.trick) == match.n - 1
        if last:
            p = max(regular, key=lambda p: (self._danger(k, p.card), p.card.rank))
            self._last_reason = f"взятка моя все одно — віддаю сильну {p.card}"
            return p
        scored = [(k.p_win(p), p) for p in regular]
        p = min(scored, key=lambda x: (x[0], x[1].card.rank))[1]
        self._last_reason = f"мінімальний ризик: {p.card}"
        return p

    def _future(self, k: Knowledge, regular: list[Play]) -> float:
        return sum(k.p_card_wins(p.card, as_lead=True) for p in regular)

    def _danger(self, k: Knowledge, card: Card) -> float:
        return k.p_card_wins(card, as_lead=True) + (0.3 if k.trump is not None and card.suit is k.trump else 0.0)

    def _cheapest(self, k: Knowledge, regular: list[Play], trump) -> Play:
        return min(regular, key=lambda p: (k.p_card_wins(p.card, as_lead=True), p.card.rank))

    def _low_from_short(self, k: Knowledge, regular: list[Play], trump) -> Play:
        def key(p: Play):
            c = p.card
            cnt = sum(1 for x in k.my_hand if x.suit is c.suit and x != SEVEN_OF_SPADES)
            return (trump is not None and c.suit is trump, cnt, c.rank)
        return min(regular, key=key)

    def _seven_lead_take(self, k: Knowledge, sevens: dict) -> Play:
        if SevenMode.LEAD_HIGH_TRUMP in sevens and k.trumps_out() > 0 and any(
            c.suit is k.trump and c != SEVEN_OF_SPADES for c in k.my_hand
        ):
            return sevens[SevenMode.LEAD_HIGH_TRUMP]
        # «старша [масть]»: strip opponents' top cards where mine are not masters yet
        best, best_v = None, -1
        options = [q for q in self._seven_variants(k) if q.seven_mode is SevenMode.LEAD_HIGH_SUIT]
        for q in options:
            si = SUIT_INDEX[q.declared_suit]
            mine = [c for c in k.my_hand if c.suit is q.declared_suit and c != SEVEN_OF_SPADES]
            v = sum(1 for c in mine if not k.is_master(c)) * 10 + (k.unseen & SUIT_MASK[si]).bit_count()
            if v > best_v:
                best, best_v = q, v
        return best or next(iter(sevens.values()))

    def _seven_variants(self, k: Knowledge) -> list[Play]:
        return [Play(k.seat, SEVEN_OF_SPADES, SevenMode.LEAD_HIGH_SUIT, s) for s in SUITS]

    # ------------------------------------------------------------------ interface

    def choose(self, match, seat, rng):
        allowed = match.allowed_bids(seat)
        if allowed is not None:
            return self.choose_bid(match, seat, allowed)
        legal = match.legal_plays(seat)
        if len(legal) == 1:
            return to_action(legal[0])
        k = infer(match, seat)
        return to_action(self.choose_play(match, seat, legal, k))

    def explain(self, match, seat, rng=None):
        self.choose(match, seat, rng or random.Random(0))
        return self._last_reason


# ====================================================================== pro


def _sample_world(match: ShantaMatch, k: Knowledge, rng: random.Random, use_constraints: bool) -> ShantaMatch | None:
    hands = k.sample_hands(rng, use_constraints=use_constraints)
    if hands is None:
        return None
    w = clone(match, hands)
    if k.trump_hidden and match.spec.mode.has_trump:
        # dark bidding: the trump card is unknown too — draw it like the dealer would
        dealt = set(c for h in hands for c in h)
        if match.spec.hand_size * match.n >= 36:
            tc = rng.choice(DECK)
        else:
            tc = rng.choice([c for c in DECK if c not in dealt])
        w.trump_card = tc
        w.trump = None if tc == SEVEN_OF_SPADES else tc.suit
    return w


def _equivalent_prune(k: Knowledge, legal: list[Play], prefer: Play | None = None) -> list[Play]:
    """Card counting: regular cards of one suit with no unseen card between them are
    interchangeable — keep one per run (`prefer` if it is in the run, else the lowest)."""
    keep: list[Play] = []
    by_suit: dict = {}
    for p in legal:
        if p.is_seven:
            keep.append(p)
        else:
            by_suit.setdefault(p.card.suit, []).append(p)
    for suit, ps in by_suit.items():
        ps.sort(key=lambda p: p.card.rank)
        si = SUIT_INDEX[suit]
        runs: list[list[Play]] = []
        for p in ps:
            if runs:
                prev = runs[-1][-1]
                between = _ABOVE[(si, int(prev.card.rank))] & ~_ABOVE[(si, int(p.card.rank) - 1)]
                if not (between & k.unseen):
                    runs[-1].append(p)
                    continue
            runs.append([p])
        for run in runs:
            keep.append(prefer if prefer in run else run[0])
    return keep


@dataclass
class ProParams:
    worlds: int = 40  # max sampled worlds per decision
    min_worlds: int = 8
    time_budget: float = 0.25  # seconds per decision
    bid_window: int = 2  # evaluate bids within ±window of the player's choice
    use_constraints: bool = True  # sample consistent with inferred voids (card counting)
    prune: bool = True  # drop equivalent cards
    top_k: int = 0  # with a prior_fn: evaluate only the k most promising actions (0 = all)
    rollout_plays: int = 0  # with a value_fn: stop rollouts after this many plays (0 = to the end)
    switch_z: float = 1.0  # leave the rollout policy's own choice only if gain > z·SE (0 = plain argmax)


class ProBot(Bot):
    """«Профі»: determinized Monte-Carlo with `player` rollouts.

    Reusable for «Майстер»: pass any `rollout` Bot (e.g. the network policy), a `prior_fn`
    (match, seat, actions) -> {action: score} to keep only `top_k` candidates, and a `value_fn`
    (match, seat) -> expected deal points to cut rollouts after `rollout_plays` plays.
    """

    name = "pro"

    def __init__(self, params: ProParams | None = None, rollout: Bot | None = None,
                 prior_fn=None, value_fn=None):
        self.p = params or ProParams()
        self.rollout = rollout or PlayerBot()
        self.prior_fn = prior_fn
        self.value_fn = value_fn
        self.last_stats: dict = {}

    def _rollout(self, w: ShantaMatch, seat: int, rng: random.Random) -> float:
        pol = self.rollout
        if not isinstance(pol, PlayerBot) or self.value_fn is not None:
            return self._rollout_generic(w, seat, rng)
        while True:
            ph = w.phase
            if ph is Phase.TRICK_COMPLETE:
                w.advance()
                continue
            if ph is Phase.DEAL_COMPLETE or ph is Phase.FINISHED:
                break
            s = w.turn
            allowed = w.allowed_bids(s)
            if allowed is not None:
                w.bid(s, pol.choose_bid(w, s, allowed))
                continue
            legal = w.legal_plays(s)
            if len(legal) == 1:
                p = legal[0]
            else:
                p = pol.choose_play(w, s, legal, infer(w, s))
            w.play(s, p.card, p.seven_mode, p.declared_suit)
        return w.history[-1]["results"][seat]["points"]

    def _rollout_generic(self, w: ShantaMatch, seat: int, rng: random.Random) -> float:
        plays = 0
        while True:
            ph = w.phase
            if ph is Phase.TRICK_COMPLETE:
                w.advance()
                continue
            if ph is Phase.DEAL_COMPLETE or ph is Phase.FINISHED:
                return w.history[-1]["results"][seat]["points"]
            if self.value_fn is not None and self.p.rollout_plays and plays >= self.p.rollout_plays:
                return float(self.value_fn(w, seat))
            s = w.turn
            apply_action(w, s, self.rollout.choose(w, s, rng))
            plays += 1

    def candidates(self, match: ShantaMatch, seat: int, k: Knowledge, rng: random.Random,
                   default: int | None = None) -> list[int]:
        allowed = match.allowed_bids(seat)
        if allowed is not None:
            base = self.rollout.choose_bid(match, seat, allowed)
            return [b for b in allowed if abs(b - base) <= self.p.bid_window]
        legal = match.legal_plays(seat)
        if self.p.prune:
            pref = from_action(default, match, seat) if default is not None else None
            legal = _equivalent_prune(k, legal, pref if isinstance(pref, Play) else None)
        acts = [to_action(p) for p in legal]
        if self.prior_fn is not None and self.p.top_k and len(acts) > self.p.top_k:
            pri = self.prior_fn(match, seat, acts)
            acts = sorted(acts, key=lambda a: -pri.get(a, 0.0))[: self.p.top_k]
        return acts

    def evaluate(self, match: ShantaMatch, seat: int, rng: random.Random, default: int | None = None) -> dict[int, float]:
        k = infer(match, seat)
        cands = self.candidates(match, seat, k, rng, default)
        if default is not None and default not in cands:
            cands.append(default)  # always compare against the heuristic's own move
        if len(cands) <= 1:
            return {a: 0.0 for a in cands}
        totals = {a: 0.0 for a in cands}
        samples: dict[int, list[float]] = {a: [] for a in cands}
        t0 = time.perf_counter()
        worlds = 0
        for _ in range(self.p.worlds):
            w0 = _sample_world(match, k, rng, self.p.use_constraints)
            if w0 is None:
                break
            for a in cands:
                w = clone(w0)
                apply_action(w, seat, a)
                v = self._rollout(w, seat, rng)
                totals[a] += v
                samples[a].append(v)
            worlds += 1
            if worlds >= self.p.min_worlds and time.perf_counter() - t0 > self.p.time_budget:
                break
        self.last_stats = {"worlds": worlds, "candidates": len(cands), "seconds": time.perf_counter() - t0}
        self.last_samples = samples
        return {a: v / max(1, worlds) for a, v in totals.items()}

    def choose(self, match, seat, rng):
        acts = legal_actions(match, seat)
        if len(acts) == 1:
            return acts[0]
        default = self.rollout.choose(match, seat, rng)
        vals = self.evaluate(match, seat, rng, default)
        if not vals:
            return default
        best = max(vals, key=lambda a: vals[a])
        if best == default or default not in vals or self.p.switch_z <= 0:
            return best
        # deviate from the heuristic only when the paired gain is statistically convincing
        d = [x - y for x, y in zip(self.last_samples[best], self.last_samples[default])]
        n = len(d)
        if n < 2:
            return best
        mu = sum(d) / n
        se = (sum((x - mu) ** 2 for x in d) / (n - 1) / n) ** 0.5
        return best if mu > self.p.switch_z * se else default

    def explain(self, match, seat, rng=None):
        rng = rng or random.Random(0)
        vals = self.evaluate(match, seat, rng)
        parts = []
        for a, v in sorted(vals.items(), key=lambda x: -x[1])[:4]:
            x = from_action(a, match, seat)
            label = f"замовлення {x}" if isinstance(x, int) else str(x.card) + (f" {x.seven_mode.value}" if x.seven_mode else "")
            parts.append(f"{label}: {v:+.1f}")
        return f"{self.last_stats.get('worlds', 0)} розкладів; " + ", ".join(parts)


BOTS = {"novice": NoviceBot, "player": PlayerBot, "pro": ProBot}


def make_bot(spec: str) -> Bot:
    """'pro', 'pro:worlds=20/time_budget=0.1', 'pro:use_constraints=0' … (params separated by '/')."""
    name, _, args = spec.partition(":")
    cls = BOTS[name]
    if not args:
        return cls()
    kw = {}
    for part in args.split("/"):
        key, _, val = part.partition("=")
        kw[key] = float(val) if "." in val else int(val)
    if cls is ProBot:
        p = ProParams(**{k: (bool(v) if k in ("use_constraints", "prune") else v) for k, v in kw.items()})
        return ProBot(p)
    if cls is PlayerBot:
        return PlayerBot(PlayerParams(**kw))
    return cls()
