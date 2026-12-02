"""Arena: bots play full matches (or single deals) against each other with seat rotation.

    uv run python -m ai.arena --bots novice,player --games 500 --players 4
    uv run python -m ai.arena --bots player,pro --games 300 --players 4 --unit deal --modes all

Reports per bot: mean deal points ± 95% CI (CI over games: a game's mean is one sample), exact-bid
%, match win share (ties split), decisions/sec; for two bots also the paired per-game difference.
"""

from __future__ import annotations

import argparse
import math
import multiprocessing as mp
import random
import time
from collections import defaultdict
from dataclasses import dataclass, field

from ai.bots import make_bot
from games.shanta.match import MatchConfig, ModeType, Phase, ShantaMatch

MODE_SETS = {
    "standard": [ModeType.STANDARD],
    "all": list(ModeType),
    "mixed": list(ModeType),
    **{m.value: [m] for m in ModeType},
}


def lineup(bots: list[str], players: int, game: int) -> list[str]:
    """Seat -> bot spec; bots cycle over seats and the lineup rotates every game."""
    base = [bots[i % len(bots)] for i in range(players)]
    r = game % players
    return base[r:] + base[:r]


def _config(modes: str, extra_deals) -> MatchConfig:
    return MatchConfig(modes=MODE_SETS[modes], extra_mode_deals=extra_deals)


def play_game(args: tuple) -> dict:
    specs, players, modes, unit, seed, extra = args
    rng = random.Random(seed)
    bots = {s: make_bot(s) for s in set(specs)}
    m = ShantaMatch(players, _config(modes, extra), rng=random.Random(seed * 7919 + 1))
    if unit == "deal":
        m._start_deal(rng.randrange(len(m.schedule)))
    deal_pts = [[] for _ in range(players)]
    deal_modes: list[str] = []
    exact = [[0, 0] for _ in range(players)]
    dec = defaultdict(lambda: [0, 0.0])
    while m.phase is not Phase.FINISHED:
        if m.phase is Phase.TRICK_COMPLETE:
            m.advance()
            continue
        if m.phase is Phase.DEAL_COMPLETE:
            res = m.history[-1]
            deal_modes.append(res["mode"])
            for r in res["results"]:
                deal_pts[r["seat"]].append(r["points"])
                if r["bid"] is not None:
                    exact[r["seat"]][1] += 1
                    exact[r["seat"]][0] += int(r["bid"] == r["taken"])
            if unit == "deal":
                break
            m.advance()
            continue
        s = m.turn
        spec = specs[s]
        t0 = time.perf_counter()
        bots[spec].act(m, s, rng)
        d = dec[spec]
        d[0] += 1
        d[1] += time.perf_counter() - t0
    winners = m.winners if unit == "match" else None
    if unit == "deal":
        pts = [p[0] for p in deal_pts]
        best = max(pts)
        winners = [s for s in range(players) if pts[s] == best]
    return {"specs": specs, "deal_pts": deal_pts, "modes": deal_modes, "exact": exact, "winners": winners, "dec": dict(dec)}


def ci95(xs: list[float]) -> tuple[float, float]:
    n = len(xs)
    if n == 0:
        return float("nan"), float("nan")
    mu = sum(xs) / n
    if n < 2:
        return mu, float("nan")
    var = sum((x - mu) ** 2 for x in xs) / (n - 1)
    return mu, 1.96 * math.sqrt(var / n)


@dataclass
class Report:
    bots: list[str]
    games: int
    per_game_mean: dict = field(default_factory=lambda: defaultdict(list))
    win_share: dict = field(default_factory=lambda: defaultdict(list))
    exact: dict = field(default_factory=lambda: defaultdict(lambda: [0, 0]))
    dec: dict = field(default_factory=lambda: defaultdict(lambda: [0, 0.0]))
    diffs: list = field(default_factory=list)
    by_mode: dict = field(default_factory=lambda: defaultdict(lambda: [0.0, 0]))

    def add(self, g: dict) -> None:
        specs = g["specs"]
        by_bot = defaultdict(list)
        for s, spec in enumerate(specs):
            by_bot[spec] += g["deal_pts"][s]
            for mode, pts in zip(g["modes"], g["deal_pts"][s]):
                acc = self.by_mode[(spec, mode)]
                acc[0] += pts
                acc[1] += 1
            self.exact[spec][0] += g["exact"][s][0]
            self.exact[spec][1] += g["exact"][s][1]
        for spec, pts in by_bot.items():
            self.per_game_mean[spec].append(sum(pts) / len(pts))
            seats = [s for s in range(len(specs)) if specs[s] == spec]
            w = g["winners"]
            # share of the win taken by this bot's seats (ties split); baseline = its share of seats
            self.win_share[spec].append(sum(1 for s in seats if s in w) / len(w))
        for spec, (c, t) in g["dec"].items():
            self.dec[spec][0] += c
            self.dec[spec][1] += t
        if len(self.bots) == 2 and all(b in by_bot for b in self.bots):
            a, b = self.bots
            self.diffs.append(sum(by_bot[b]) / len(by_bot[b]) - sum(by_bot[a]) / len(by_bot[a]))

    def table(self) -> str:
        lines = [f"{'bot':<34} {'deal pts':>16} {'exact bid %':>12} {'win share %':>14} {'dec/s':>9} {'ms/dec':>8}"]
        for spec in self.bots:
            mu, ci = ci95(self.per_game_mean[spec])
            ex = self.exact[spec]
            ws_mu, ws_ci = ci95(self.win_share[spec])
            c, t = self.dec[spec]
            lines.append(
                f"{spec:<34} {mu:>8.2f} ± {ci:<5.2f} {100 * ex[0] / max(1, ex[1]):>11.1f} "
                f"{100 * ws_mu:>7.1f} ± {100 * ws_ci:<4.1f} {c / max(t, 1e-9):>9.0f} {1000 * t / max(1, c):>8.2f}"
            )
        modes = sorted({m for _, m in self.by_mode})
        if len(modes) > 1:
            lines.append("mean deal points by mode: " + "  ".join(
                f"{m}: " + "/".join(f"{self.by_mode[(b, m)][0] / max(1, self.by_mode[(b, m)][1]):.1f}" for b in self.bots)
                for m in modes) + f"   ({'/'.join(self.bots)})")
        if self.diffs:
            mu, ci = ci95(self.diffs)
            lines.append(f"paired diff ({self.bots[1]} − {self.bots[0]}) per deal: {mu:+.2f} ± {ci:.2f}  (n={len(self.diffs)})")
        return "\n".join(lines)


def run(bots: list[str], games: int, players: int, modes: str = "standard", unit: str = "match",
        seed: int = 0, workers: int | None = None, extra="per_player") -> Report:
    tasks = [(lineup(bots, players, g), players, modes, unit, seed * 1_000_003 + g, extra) for g in range(games)]
    rep = Report(bots, games)
    if workers == 1:
        for t in tasks:
            rep.add(play_game(t))
    else:
        with mp.Pool(workers or mp.cpu_count()) as pool:
            for res in pool.imap_unordered(play_game, tasks, chunksize=1):
                rep.add(res)
    return rep


def main() -> None:
    ap = argparse.ArgumentParser(description="Shanta bot arena")
    ap.add_argument("--bots", default="novice,player")
    ap.add_argument("--games", type=int, default=200)
    ap.add_argument("--players", type=int, default=4)
    ap.add_argument("--modes", default="standard", choices=sorted(MODE_SETS))
    ap.add_argument("--unit", default="match", choices=["match", "deal"])
    ap.add_argument("--extra-deals", default="per_player")
    ap.add_argument("--seed", type=int, default=0)
    ap.add_argument("--workers", type=int, default=None)
    a = ap.parse_args()
    extra = a.extra_deals if a.extra_deals == "per_player" else int(a.extra_deals)
    t0 = time.time()
    rep = run(a.bots.split(","), a.games, a.players, a.modes, a.unit, a.seed, a.workers, extra)
    print(f"{a.games} × {a.unit}, {a.players} players, modes={a.modes}, {time.time() - t0:.0f}s")
    print(rep.table())


if __name__ == "__main__":
    main()
