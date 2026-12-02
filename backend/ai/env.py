"""Self-play environment: one Shanta deal at a time over the real engine.

    env = DealEnv(seed=1)
    env.reset()
    while not env.done:
        seat, obs, mask = env.observe()
        env.step(some_action_from(mask))
    env.points, env.rewards

Each reset picks a random player count (2–6), a random mode and a random hand size from that
mode's real schedule (deal_schedule), so the deal's first seat also varies. Pause phases
(finished trick) are advanced automatically. `VecEnv` steps many envs in lock-step and auto-resets.
"""

from __future__ import annotations

import random

import numpy as np

from ai.obs import N_ACTIONS, action_mask, apply_action, encode, obs_size
from ai.rewards import deal_rewards, load_weights
from games.shanta.match import MatchConfig, ModeType, Phase, ShantaMatch


class DealEnv:
    def __init__(self, seed: int | None = None, players: int | tuple[int, ...] = (2, 3, 4, 5, 6),
                 modes: list[ModeType] | None = None, knowledge: bool = True,
                 weights: dict[str, float] | None = None, dark_multiplier: int = 2):
        self.rng = random.Random(seed)
        self.players = (players,) if isinstance(players, int) else tuple(players)
        self.modes = modes or list(ModeType)
        self.knowledge = knowledge
        self.weights = weights if weights is not None else load_weights()
        self.dark_multiplier = dark_multiplier
        self.match: ShantaMatch | None = None
        self.points: list[int] | None = None
        self.rewards: list[float] | None = None
        self.deal: dict | None = None

    @property
    def obs_size(self) -> int:
        return obs_size(self.knowledge)

    def reset(self) -> None:
        n = self.rng.choice(self.players)
        mode = self.rng.choice(self.modes)
        cfg = MatchConfig(modes=[mode], dark_multiplier=self.dark_multiplier)
        m = ShantaMatch(n, cfg, rng=random.Random(self.rng.getrandbits(64)))
        idx = self.rng.randrange(len(m.schedule))
        if idx:
            m._start_deal(idx)  # jump to a random deal of the schedule (hand size / first seat)
        self.match = m
        self.points = self.rewards = self.deal = None

    @property
    def done(self) -> bool:
        return self.match is None or self.match.phase in (Phase.DEAL_COMPLETE, Phase.FINISHED)

    @property
    def seat(self) -> int | None:
        return None if self.done else self.match.turn

    def observe(self) -> tuple[int, np.ndarray, np.ndarray]:
        s = self.seat
        assert s is not None
        return s, encode(self.match, s, self.knowledge), action_mask(self.match, s)

    def step(self, action: int) -> bool:
        m = self.match
        apply_action(m, m.turn, int(action))
        while m.phase is Phase.TRICK_COMPLETE:
            m.advance()
        if m.phase is Phase.DEAL_COMPLETE:
            self.deal = m.history[-1]
            self.points = [r["points"] for r in sorted(self.deal["results"], key=lambda r: r["seat"])]
            self.rewards = deal_rewards(self.deal, self.weights)
            return True
        return False


class VecEnv:
    """Many DealEnvs stepped together (auto-reset)."""

    def __init__(self, num: int, seed: int = 0, **kw):
        self.envs = [DealEnv(seed=seed * 100_003 + i, **kw) for i in range(num)]
        for e in self.envs:
            e.reset()
        self.size = self.envs[0].obs_size

    def observe(self) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """(seats[B], obs[B, D], mask[B, 65]) for whoever is to act in each env."""
        B = len(self.envs)
        seats = np.zeros(B, dtype=np.int64)
        obs = np.zeros((B, self.size), dtype=np.float32)
        mask = np.zeros((B, N_ACTIONS), dtype=bool)
        for i, e in enumerate(self.envs):
            seats[i], obs[i], mask[i] = e.observe()
        return seats, obs, mask

    def step(self, actions) -> list[tuple[int, dict, list[float]]]:
        """Apply one action per env; returns finished deals as (env index, history entry, rewards)."""
        done = []
        for i, (e, a) in enumerate(zip(self.envs, actions)):
            if e.step(int(a)):
                done.append((i, e.deal, e.rewards))
                e.reset()
        return done
