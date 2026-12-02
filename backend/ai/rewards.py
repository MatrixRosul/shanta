"""Reward shaping loaded from ai/rewards.toml (see comments there)."""

from __future__ import annotations

import tomllib
from pathlib import Path

DEFAULT_PATH = Path(__file__).with_name("rewards.toml")
COMPONENTS = ("points", "exact_bonus", "miss_penalty", "relative")


def load_weights(path: str | Path | None = None) -> dict[str, float]:
    with open(path or DEFAULT_PATH, "rb") as f:
        data = tomllib.load(f)
    w = {c: 0.0 for c in COMPONENTS}
    for k, v in data.get("weights", {}).items():
        if k not in w:
            raise ValueError(f"unknown reward component: {k}")
        w[k] = float(v)
    return w


def components(deal: dict) -> list[dict[str, float]]:
    """Per-seat components from a `match.history` entry."""
    res = sorted(deal["results"], key=lambda r: r["seat"])
    pts = [r["points"] for r in res]
    n = len(res)
    out = []
    for r in res:
        bid, taken = r["bid"], r["taken"]
        others = (sum(pts) - r["points"]) / (n - 1) if n > 1 else 0.0
        out.append({
            "points": r["points"] / 10,
            "exact_bonus": 1.0 if bid is not None and bid == taken else 0.0,
            "miss_penalty": -abs(taken - bid) if bid is not None else 0.0,
            "relative": (r["points"] - others) / 10,
        })
    return out


def deal_rewards(deal: dict, weights: dict[str, float] | None = None) -> list[float]:
    w = weights if weights is not None else load_weights()
    return [sum(w[c] * comp[c] for c in COMPONENTS) for comp in components(deal)]
