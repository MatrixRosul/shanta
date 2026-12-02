"""In-memory rooms: players, connections, and the async driver around ShantaMatch.

Every mutation goes through `Room.lock`. After each change the room
re-broadcasts personalized state and (re)schedules exactly one pending
automatic step: pause → advance, bot move, or turn-timer auto move.
"""

from __future__ import annotations

import asyncio
import logging
import random
import secrets
import string
import time
import uuid
from collections.abc import Callable
from dataclasses import dataclass, field

from fastapi import WebSocket

from app import history, memes
from app.db import utcnow

from engine.cards import Card, Suit
from games.shanta.bot import bot_action
from games.shanta.match import MAX_PLAYERS, MIN_PLAYERS, GameError, MatchConfig, Phase, ShantaMatch
from games.shanta.trick import SevenMode

log = logging.getLogger("shanta.rooms")

TRICK_PAUSE = 1.5
DEAL_PAUSE = 5.0
BOT_DELAY = (0.7, 1.4)
BOT_NAMES = ["Бот Тарас", "Бот Оксана", "Бот Степан", "Бот Марічка", "Бот Петро", "Бот Ганна"]
# Sticker pack ids (must match frontend/src/components/stickers). See docs/protocol.md.
STICKERS = {
    "yes", "lol", "wow", "cry", "sweat", "seven",
    "dark", "trump", "hurry", "clap", "facepalm", "luck",
}
REACTION_COOLDOWN = 0.8  # seconds per player
CODE_ALPHABET = "".join(c for c in string.ascii_uppercase + string.digits if c not in "O0I1L")


@dataclass
class Player:
    id: str
    name: str
    token: str
    seat: int
    is_bot: bool = False
    user_id: str | None = None
    last_reaction: float = 0.0
    sockets: set[WebSocket] = field(default_factory=set)

    @property
    def connected(self) -> bool:
        return self.is_bot or bool(self.sockets)


class Room:
    def __init__(self, code: str):
        self.code = code
        self.players: list[Player] = []
        self.host_id: str | None = None
        self.config = MatchConfig()
        self.match: ShantaMatch | None = None
        self.lock = asyncio.Lock()
        self.turn_deadline: float | None = None  # unix seconds
        self.last_activity = time.time()
        self._task: asyncio.Task | None = None
        self._rng = random.Random()
        self.started_at = None
        self.saved = False

    # ------------------------------------------------------------ status

    @property
    def status(self) -> str:
        if self.match is None:
            return "lobby"
        return "finished" if self.match.phase is Phase.FINISHED else "playing"

    def by_token(self, token: str) -> Player | None:
        return next((p for p in self.players if p.token == token and not p.is_bot), None)

    def by_id(self, pid: str) -> Player | None:
        return next((p for p in self.players if p.id == pid), None)

    def by_seat(self, seat: int) -> Player:
        return next(p for p in self.players if p.seat == seat)

    # ------------------------------------------------------------ lobby ops (call under lock)

    def by_user(self, user_id: str) -> Player | None:
        return next((p for p in self.players if p.user_id == user_id), None)

    def add_player(self, name: str, is_bot: bool = False, user_id: str | None = None) -> Player:
        if self.status != "lobby":
            raise GameError("Гра вже йде")
        if len(self.players) >= MAX_PLAYERS:
            raise GameError("Кімната заповнена")
        name = name.strip()[:24] or "Гравець"
        p = Player(uuid.uuid4().hex[:10], name, secrets.token_urlsafe(24), len(self.players), is_bot, user_id)
        self.players.append(p)
        if self.host_id is None and not is_bot:
            self.host_id = p.id
        return p

    def _reseat(self) -> None:
        for i, p in enumerate(self.players):
            p.seat = i

    # ------------------------------------------------------------ state

    def state_for(self, player: Player | None) -> dict:
        game = None
        if self.match is not None:
            seat = player.seat if player else None
            game = self.match.view(seat)
            for s in game["seats"]:
                s["player_id"] = self.by_seat(s["seat"]).id
            game["turn_deadline"] = int(self.turn_deadline * 1000) if self.turn_deadline else None
        return {
            "code": self.code,
            "me": player.id if player else None,
            "host_id": self.host_id,
            "status": self.status,
            "config": self.config.to_dict(),
            "players": [
                {"id": p.id, "name": p.name, "seat": p.seat, "is_bot": p.is_bot, "user_id": p.user_id, "connected": p.connected}
                for p in sorted(self.players, key=lambda p: p.seat)
            ],
            "game": game,
        }

    async def broadcast(self) -> None:
        for p in self.players:
            if not p.sockets:
                continue
            msg = {"type": "state", "state": self.state_for(p)}
            for ws in list(p.sockets):
                try:
                    await ws.send_json(msg)
                except Exception:  # noqa: BLE001 - dead socket, drop it
                    p.sockets.discard(ws)

    async def send_all(self, msg: dict) -> None:
        for p in self.players:
            for ws in list(p.sockets):
                try:
                    await ws.send_json(msg)
                except Exception:  # noqa: BLE001
                    p.sockets.discard(ws)

    # ------------------------------------------------------------ client messages

    async def handle(self, player: Player, msg: dict, ws: WebSocket) -> None:
        kind = msg.get("type")
        if kind == "react":
            sticker = msg.get("sticker")
            if not isinstance(sticker, str) or not (sticker in STICKERS or memes.is_valid_reaction_meme(sticker)):
                await ws.send_json({"type": "error", "message": "Невідомий стікер"})
                return
            now = time.time()
            if now - player.last_reaction < REACTION_COOLDOWN:
                return
            player.last_reaction = now
            await self.send_all({"type": "reaction", "player_id": player.id, "sticker": sticker})
            return

        async with self.lock:
            self.last_activity = time.time()
            try:
                self._apply(player, kind, msg)
            except GameError as e:
                await ws.send_json({"type": "error", "message": str(e)})
                return
            except (KeyError, ValueError, TypeError) as e:
                await ws.send_json({"type": "error", "message": f"Некоректне повідомлення: {e}"})
                return
            await self._changed()

    def _require_host(self, player: Player) -> None:
        if player.id != self.host_id:
            raise GameError("Лише хост може це зробити")

    def _apply(self, player: Player, kind: str | None, msg: dict) -> None:
        if kind == "set_config":
            self._require_host(player)
            if self.status != "lobby":
                raise GameError("Налаштування змінюються лише в лобі")
            self.config = MatchConfig.from_dict(msg["config"])
        elif kind == "add_bot":
            self._require_host(player)
            used = {p.name for p in self.players}
            name = next((n for n in BOT_NAMES if n not in used), "Бот")
            self.add_player(name, is_bot=True)
        elif kind == "remove_player":
            self._require_host(player)
            if self.status != "lobby":
                raise GameError("Видаляти гравців можна лише в лобі")
            target = self.by_id(msg["player_id"])
            if target is None or target.id == self.host_id:
                raise GameError("Не можна видалити цього гравця")
            self.players.remove(target)
            for ws in list(target.sockets):
                asyncio.create_task(ws.close(code=4001))
            self._reseat()
        elif kind == "start":
            self._require_host(player)
            if self.status != "lobby":
                raise GameError("Гра вже йде")
            if not MIN_PLAYERS <= len(self.players) <= MAX_PLAYERS:
                raise GameError(f"Потрібно {MIN_PLAYERS}–{MAX_PLAYERS} гравців")
            self.match = ShantaMatch(len(self.players), self.config)
            self.started_at = utcnow()
            self.saved = False
        elif kind == "back_to_lobby":
            self._require_host(player)
            if self.status != "finished":
                raise GameError("Гра ще не завершена")
            self.match = None
        elif kind == "bid":
            self._game().bid(player.seat, int(msg["value"]))
        elif kind == "play":
            mode = msg.get("seven_mode")
            suit = msg.get("declared_suit")
            self._game().play(
                player.seat,
                Card.parse(str(msg["card"])),
                SevenMode(mode) if mode else None,
                Suit(suit) if suit else None,
            )
        else:
            raise GameError(f"Невідомий тип повідомлення: {kind}")

    def _game(self) -> ShantaMatch:
        if self.match is None:
            raise GameError("Гра не почалась")
        return self.match

    # ------------------------------------------------------------ automation

    async def _changed(self) -> None:
        """Call under lock after every state change."""
        if self.status == "finished" and not self.saved:
            self.saved = True
            data = history.snapshot(self)
            asyncio.create_task(self._save(data))
        self._schedule_next()
        await self.broadcast()

    def _cancel_pending(self) -> None:
        if self._task and self._task is not asyncio.current_task():
            self._task.cancel()
        self._task = None

    def _schedule_next(self) -> None:
        self._cancel_pending()
        self.turn_deadline = None
        m = self.match
        if m is None or m.phase is Phase.FINISHED:
            return
        if m.phase is Phase.TRICK_COMPLETE:
            self._later(TRICK_PAUSE, m.advance)
        elif m.phase is Phase.DEAL_COMPLETE:
            self._later(DEAL_PAUSE, m.advance)
        elif m.turn is not None:
            seat = m.turn
            current = self.by_seat(seat)
            if current.is_bot:
                self._later(self._rng.uniform(*BOT_DELAY), lambda: bot_action(m, seat, self._rng))
            elif self.config.turn_seconds > 0:
                self.turn_deadline = time.time() + self.config.turn_seconds
                self._later(self.config.turn_seconds, lambda: m.auto_action(seat))

    def _later(self, delay: float, action: Callable[[], None]) -> None:
        async def run() -> None:
            await asyncio.sleep(delay)
            async with self.lock:
                if self._task is not asyncio.current_task():
                    return  # superseded
                self._task = None
                try:
                    action()
                except GameError:
                    log.exception("automatic action failed in room %s", self.code)
                await self._changed()

        self._task = asyncio.create_task(run())

    async def _save(self, data: dict) -> None:
        try:
            await history.save_game(data)
        except Exception:  # noqa: BLE001 - never break the game because of storage
            log.exception("failed to save finished game in room %s", self.code)

    def shutdown(self) -> None:
        self._cancel_pending()


class RoomManager:
    def __init__(self) -> None:
        self.rooms: dict[str, Room] = {}

    def _new_code(self) -> str:
        while True:
            code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(5))
            if code not in self.rooms:
                return code

    def create(self) -> Room:
        room = Room(self._new_code())
        self.rooms[room.code] = room
        return room

    def get(self, code: str) -> Room | None:
        return self.rooms.get(code.upper())

    def cleanup(self, idle_seconds: float = 6 * 3600) -> None:
        now = time.time()
        for code, room in list(self.rooms.items()):
            if now - room.last_activity > idle_seconds and not any(p.sockets for p in room.players):
                room.shutdown()
                del self.rooms[code]
