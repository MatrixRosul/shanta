"""Shanta as a platform game: adapts `ShantaMatch` to `games.base.Match` (rules engine unchanged)."""

from __future__ import annotations

import random

from engine.cards import Card, Suit
from games.base import NO_STEP, GameError, GameModule, Step, opt_str, strict_int
from games.shanta.bot import bot_action
from games.shanta.match import MAX_PLAYERS, MIN_PLAYERS, MatchConfig, Phase, ShantaMatch
from games.shanta.trick import SevenMode

TRICK_PAUSE = 1.5  # seconds the finished trick stays on the table
DEAL_PAUSE = 5.0  # seconds for the deal results


class ShantaGameMatch(ShantaMatch):
    """`ShantaMatch` + the platform `Match` interface (pauses are read at call time so tests can patch them)."""

    @property
    def finished(self) -> bool:
        return self.phase is Phase.FINISHED

    @property
    def turn_seat(self) -> int | None:
        return self.turn if self.phase in (Phase.BIDDING, Phase.PLAYING) else None

    def next_step(self) -> Step:
        if self.phase is Phase.TRICK_COMPLETE:
            return Step.pause(TRICK_PAUSE)
        if self.phase is Phase.DEAL_COMPLETE:
            return Step.pause(DEAL_PAUSE)
        seat = self.turn_seat
        return NO_STEP if seat is None else Step.turn(seat)

    def apply(self, seat: int, msg: dict, *, at_ms: float | None = None) -> None:  # at_ms: unused
        kind = msg.get("type")
        if kind == "bid":
            self.bid(seat, strict_int(msg.get("value")))
        elif kind == "play":
            card = msg.get("card")
            mode = opt_str(msg.get("seven_mode"))
            suit = opt_str(msg.get("declared_suit"))
            try:
                parsed = Card.parse(card) if isinstance(card, str) else None
            except ValueError:
                parsed = None
            if parsed is None:
                raise GameError("Некоректна карта")
            try:
                seven = SevenMode(mode) if mode else None
                declared = Suit(suit) if suit else None
            except ValueError as e:
                raise GameError("Некоректний режим 7♠ або масть") from e
            self.play(seat, parsed, seven, declared)
        else:
            raise GameError("Невідомий тип повідомлення")

    def bot_action(self, seat: int, rng: random.Random, *, at_ms: float | None = None) -> None:
        bot_action(self, seat, rng)

    def auto_action(self, seat: int, *, at_ms: float | None = None) -> None:
        super().auto_action(seat)

    def progress(self) -> dict:
        return {"index": self.deal_index + 1, "total": len(self.schedule)}

    def history_record(self) -> dict:
        return {
            "deals_total": len(self.schedule),
            "modes": [mode.value for mode in self.config.modes],
            "config": self.config.to_dict(),
            "schedule": [{"mode": d.mode.value, "hand_size": d.hand_size} for d in self.schedule],
            "history": self.history,
        }


class ShantaModule(GameModule):
    id = "shanta"
    title = "Шанта"
    tagline = "Карткова гра на взятки з замовленням"
    min_players = MIN_PLAYERS
    max_players = MAX_PLAYERS
    message_types = frozenset({"bid", "play"})

    def default_config(self) -> MatchConfig:
        return MatchConfig()

    def config_from_dict(self, d: object) -> MatchConfig:
        return MatchConfig.from_dict(d)  # type: ignore[arg-type] - validates the type itself

    def config_to_dict(self, config: MatchConfig) -> dict:
        return config.to_dict()

    def turn_seconds(self, config: MatchConfig) -> int:
        return config.turn_seconds

    def create_match(self, players: int, config: MatchConfig) -> ShantaGameMatch:
        return ShantaGameMatch(players, config)


SHANTA = ShantaModule()
