"""Platform contract between `app/rooms.py` and a game module. See docs/adding-a-game.md.

A game = a `GameModule` (catalog metadata + config + match factory) registered in
`games/registry.py`, plus a `Match` (pure, synchronous state machine, no I/O).
The platform owns timers, bots scheduling, offline auto-moves, host, stickers and history.
"""

from __future__ import annotations

import random
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, ClassVar, Literal, Protocol


class GameError(ValueError):
    """Rule / validation error. The message (Ukrainian) is shown to the player as is."""


def strict_int(value: object, message: str = "Очікується ціле число") -> int:
    """JSON int only: bool/float/str are rejected (bool is an int subclass)."""
    if isinstance(value, bool) or not isinstance(value, int):
        raise GameError(message)
    return value


def opt_str(value: object, message: str = "Некоректне повідомлення") -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise GameError(message)
    return value


@dataclass(frozen=True)
class Step:
    """What the platform should do next with a running match.

    - ``pause``: wait ``delay`` seconds, then call ``match.advance()`` (e.g. show a finished trick);
    - ``turn``: it is ``seat``'s move (bot / turn timer / offline auto-move are handled by the platform);
    - ``concurrent``: several ``seats`` may act at once (e.g. a reaction window). The platform runs, for each
      seat still listed: a bot -> ``bot_action`` after its own delay rolled once per window from ``bot_delay``;
      an offline human -> ``auto_action`` right away; an online human with the turn timer on ->
      ``auto_action`` when ``turn_seconds`` since the window opened run out. ``key`` identifies the window:
      while it stays the same the platform keeps the window's start time and the bots' rolled delays
      (it re-asks ``next_step()`` after every change, so list only the seats still awaited);
    - ``none``: nothing to schedule (finished, or waiting for something the platform doesn't drive).
    """

    kind: Literal["pause", "turn", "concurrent", "none"]
    delay: float = 0.0
    seat: int | None = None
    seats: tuple[int, ...] = ()
    key: object = None
    bot_delay: tuple[float, float] = (0.0, 0.0)

    @classmethod
    def pause(cls, delay: float) -> Step:
        return cls("pause", delay=delay)

    @classmethod
    def turn(cls, seat: int) -> Step:
        return cls("turn", seat=seat)

    @classmethod
    def concurrent(cls, seats: tuple[int, ...] | list[int], key: object, bot_delay: tuple[float, float]) -> Step:
        return cls("concurrent", seats=tuple(seats), key=key, bot_delay=bot_delay)


NO_STEP = Step("none")


class Match(Protocol):
    """A running match. Seats are 0..n-1 in the room's seat order."""

    scores: list[int]

    @property
    def finished(self) -> bool: ...

    @property
    def turn_seat(self) -> int | None:
        """Seat whose move it is right now (None during pauses / when finished)."""

    def view(self, seat: int | None) -> dict:
        """JSON-able state for `seat` (None = spectator). If it has a ``seats`` list of dicts with
        ``seat``, the platform adds ``player_id`` to each; it always adds ``turn_deadline``."""

    def apply(self, seat: int, msg: dict, *, at_ms: float) -> None:
        """Parse + validate a game-specific client message (``msg["type"]`` is one of
        the module's ``message_types``) and apply it. Raises GameError. Never trust `msg`.
        ``at_ms`` — server-trusted receive time (unix ms) minus half the player's smoothed RTT
        (latency compensation for reaction games); most games ignore it."""

    def next_step(self) -> Step: ...

    def advance(self) -> None:
        """Called by the platform after a ``pause`` step."""

    def bot_action(self, seat: int, rng: random.Random, *, at_ms: float) -> None:
        """Bot move; ``at_ms`` — server time (unix ms) when it happens."""

    def auto_action(self, seat: int, *, at_ms: float) -> None:
        """Default move when the turn timer runs out / the player is offline (``at_ms`` as in ``bot_action``)."""

    def progress(self) -> dict | None:
        """Short progress for room lists (``/api/me/rooms`` field ``deal``), e.g. ``{"index", "total"}``."""

    def history_record(self) -> dict:
        """Extra columns for the finished-game record: any of
        ``deals_total, modes, config, schedule, history`` (missing ones get empty defaults)."""


class GameModule(ABC):
    """One game on the platform. Subclass, fill the metadata, register an instance."""

    id: ClassVar[str]
    title: ClassVar[str]
    tagline: ClassVar[str]
    min_players: ClassVar[int]
    max_players: ClassVar[int]
    available: ClassVar[bool] = True
    # Client message types handled by the match (everything except platform messages).
    message_types: ClassVar[frozenset[str]] = frozenset()

    @abstractmethod
    def default_config(self) -> Any: ...

    @abstractmethod
    def config_from_dict(self, d: object) -> Any:
        """Validate a client-sent config (any JSON value). Raises GameError in Ukrainian."""

    def config_to_dict(self, config: Any) -> dict:
        return config.to_dict()

    def turn_seconds(self, config: Any) -> int:
        """Turn timer in seconds; 0 = off (then the offline auto-move applies)."""
        return int(getattr(config, "turn_seconds", 0) or 0)

    @abstractmethod
    def create_match(self, players: int, config: Any) -> Match: ...

    def catalog_entry(self) -> dict:
        return {
            "id": self.id,
            "title": self.title,
            "tagline": self.tagline,
            "min_players": self.min_players,
            "max_players": self.max_players,
            "available": self.available,
        }
