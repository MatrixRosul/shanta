"""«Говно» as a platform game: config, view, platform `Match` adapter. Rules: docs/rules/govno.md."""

from __future__ import annotations

import random
from dataclasses import dataclass

from games.base import NO_STEP, GameError, GameModule, Step, strict_int
from games.govno.engine import MAX_PLAYERS, MIN_PLAYERS, GovnoGame, Phase

COLLECT_PAUSE = 1.5  # seconds to show who took the pile (rules §7)
BOT_SLAP_DELAY = (0.4, 1.5)  # bot reaction time, seconds (rules §9)

TURN_MSG = "Таймер ходу: 0 (вимкнено) або 5–60 секунд"


@dataclass
class GovnoConfig:
    turn_seconds: int = 10

    def to_dict(self) -> dict:
        return {"turn_seconds": self.turn_seconds}

    @classmethod
    def from_dict(cls, d: object) -> GovnoConfig:
        if not isinstance(d, dict):
            raise GameError("Некоректні налаштування гри")
        secs = strict_int(d.get("turn_seconds", 10), TURN_MSG)
        if secs != 0 and not 5 <= secs <= 60:
            raise GameError(TURN_MSG)
        return cls(turn_seconds=secs)


class GovnoMatch(GovnoGame):
    """`GovnoGame` + the platform `Match` interface (pauses are read at call time so tests can patch them)."""

    def __init__(self, players: int, config: GovnoConfig, rng: random.Random | None = None):
        super().__init__(players, rng)
        self.config = config

    @property
    def turn_seat(self) -> int | None:
        return self.turn if self.phase is Phase.PLAYING else None

    def next_step(self) -> Step:
        if self.phase is Phase.PLAYING:
            return Step.turn(self.turn)
        if self.phase is Phase.REACTION:
            return Step.concurrent(self.pending_slappers, ("reaction", self.reaction_id), BOT_SLAP_DELAY)
        if self.phase is Phase.COLLECT:
            return Step.pause(COLLECT_PAUSE)
        return NO_STEP

    def apply(self, seat: int, msg: dict, *, at_ms: float) -> None:
        kind = msg.get("type")
        if kind == "throw":
            self.throw(seat)
        elif kind == "slap":
            self.slap(seat, at_ms)
        else:
            raise GameError("Невідомий тип повідомлення")

    def bot_action(self, seat: int, rng: random.Random, *, at_ms: float) -> None:
        if self.phase is Phase.PLAYING and seat == self.turn:
            self.throw(seat)
        elif seat in self.pending_slappers:
            self.slap(seat, at_ms)  # bots never false-slap (rules §9)

    def auto_action(self, seat: int, *, at_ms: float) -> None:
        if self.phase is Phase.PLAYING and seat == self.turn:
            self.throw(seat)
        elif seat in self.pending_slappers:
            self.slap(seat, at_ms, forced=True)  # offline / out of time: counts as the last one (rules §4)

    def view(self, seat: int | None) -> dict:
        playing = self.phase is Phase.PLAYING
        slapped = {sl.seat for sl in self.slaps}
        in_game = seat is not None and not self.out[seat] and not self.finished
        return {
            "phase": self.phase.value,
            "seq": self.seq,
            "turn_seat": self.turn_seat,
            "pile": [c.code for c in self.pile],
            "match": self.match if self.phase is Phase.REACTION else None,
            "slaps": [sl.seat for sl in self.ordered_slaps()],
            "seats": [
                {"seat": s, "card_count": len(self.decks[s]), "out": self.out[s], "place": self.places[s] if self.out[s] or self.finished else None}
                for s in range(self.n)
            ],
            "last_take": dict(self.last_take) if self.last_take else None,
            "can_throw": playing and seat == self.turn and in_game,
            "can_slap": in_game and self.phase in (Phase.PLAYING, Phase.REACTION) and seat not in slapped,
            "scores": list(self.scores),
            "places": list(self.places) if self.finished else None,
        }

    def progress(self) -> dict | None:
        return None

    def history_record(self) -> dict:
        return {"deals_total": 0, "modes": [], "config": self.config.to_dict(), "history": list(self.history)}


class GovnoModule(GameModule):
    id = "govno"
    title = "Говно"
    tagline = "Гра на реакцію: збіг — і всі б'ють по стопці"
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    message_types = frozenset({"throw", "slap"})

    def default_config(self) -> GovnoConfig:
        return GovnoConfig()

    def config_from_dict(self, d: object) -> GovnoConfig:
        return GovnoConfig.from_dict(d)

    def turn_seconds(self, config: GovnoConfig) -> int:
        return config.turn_seconds

    def create_match(self, players: int, config: GovnoConfig) -> GovnoMatch:
        return GovnoMatch(players, config)


GOVNO = GovnoModule()
