"""All games on the platform. Adding a game = one line here (see docs/adding-a-game.md)."""

from __future__ import annotations

from games.base import GameModule
from games.govno.module import GOVNO
from games.shanta.module import SHANTA

DEFAULT_GAME = "shanta"  # POST /api/rooms without game_id (backwards compatibility)

GAMES: dict[str, GameModule] = {g.id: g for g in (SHANTA, GOVNO)}


def get_game(game_id: str) -> GameModule | None:
    return GAMES.get(game_id)


def catalog() -> list[dict]:
    return [g.catalog_entry() for g in GAMES.values()]
