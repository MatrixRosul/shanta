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
OFFLINE_AUTO_SECONDS = 60.0  # turn timer off + current player offline -> auto move after this (rules §9)
HOST_GRACE = 10.0  # host offline this long in lobby/finished -> host passes on (survives a page reload)
SEND_TIMEOUT = 3.0  # seconds; a socket slower than this is dropped so it can't stall the room

# Fire-and-forget tasks (history saves, socket closes): keep strong refs, drain on shutdown.
_background: set[asyncio.Task] = set()


def spawn(coro) -> asyncio.Task:
    task = asyncio.create_task(coro)
    _background.add(task)
    task.add_done_callback(_background.discard)
    return task


async def drain_background(timeout: float = 10.0) -> None:
    pending = [t for t in _background if not t.done()]
    if pending:
        await asyncio.wait(pending, timeout=timeout)


async def _close_quietly(ws: WebSocket, code: int = 1000) -> None:
    try:
        await asyncio.wait_for(ws.close(code=code), SEND_TIMEOUT)
    except Exception:  # noqa: BLE001 - already gone
        pass


def _strict_int(value: object) -> int:
    if isinstance(value, bool) or not isinstance(value, int):
        raise GameError("Очікується ціле число")
    return value


def _opt_str(value: object) -> str | None:
    if value is None or value == "":
        return None
    if not isinstance(value, str):
        raise GameError("Некоректне повідомлення")
    return value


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
        self._host_task: asyncio.Task | None = None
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
        if self.status == "finished":
            raise GameError("Гра вже завершилась")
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

    # ------------------------------------------------------------ presence / host

    async def presence_changed(self, player: Player) -> None:
        """Call under lock after `player`'s socket connected/disconnected."""
        m = self.match
        if (
            m is not None
            and self.config.turn_seconds == 0
            and m.phase in (Phase.BIDDING, Phase.PLAYING)
            and m.turn == player.seat
            and self.by_id(player.id) is player
        ):
            self._schedule_next()  # start / cancel the offline auto-move wait
        self._watch_host()
        await self.broadcast()

    def _watch_host(self) -> None:
        """Host offline in lobby/finished -> after HOST_GRACE pass host to the next connected human."""
        host = self.by_id(self.host_id) if self.host_id else None
        if self.status == "playing" or (host is not None and host.sockets):
            if self._host_task is not None:
                self._host_task.cancel()
                self._host_task = None
            return
        if self._host_task is None:
            self._host_task = asyncio.create_task(self._host_after(HOST_GRACE))

    async def _host_after(self, delay: float) -> None:
        await asyncio.sleep(delay)
        async with self.lock:
            if self._host_task is not asyncio.current_task():
                return
            self._host_task = None
            if self._transfer_host():
                await self.broadcast()

    def _transfer_host(self) -> bool:
        host = self.by_id(self.host_id) if self.host_id else None
        if self.status == "playing" or (host is not None and host.sockets):
            return False
        online = [p for p in self.players if not p.is_bot and p.sockets and p is not host]
        if not online:
            return False  # nobody to hand over to; re-checked on the next connect
        start = host.seat if host is not None else -1
        size = len(self.players) + 1
        self.host_id = min(online, key=lambda p: (p.seat - start) % size).id  # next by seat order
        return True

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
            "server_now": int(time.time() * 1000),  # unix ms; client uses it to correct clock skew
        }

    async def _send_many(self, items: list[tuple[Player, WebSocket, dict]]) -> None:
        """Send in parallel; a socket that errors or is slower than SEND_TIMEOUT is dropped and closed."""
        if not items:
            return

        async def one(p: Player, ws: WebSocket, msg: dict) -> None:
            try:
                await asyncio.wait_for(ws.send_json(msg), SEND_TIMEOUT)
            except Exception:  # noqa: BLE001 - dead or stuck socket
                p.sockets.discard(ws)
                spawn(_close_quietly(ws))

        await asyncio.gather(*(one(p, ws, m) for p, ws, m in items))

    async def broadcast(self) -> None:
        items = []
        for p in self.players:
            if not p.sockets:
                continue
            msg = {"type": "state", "state": self.state_for(p)}
            items += [(p, ws, msg) for ws in list(p.sockets)]
        await self._send_many(items)

    async def send_all(self, msg: dict) -> None:
        await self._send_many([(p, ws, msg) for p in self.players for ws in list(p.sockets)])

    # ------------------------------------------------------------ client messages

    async def handle(self, player: Player, msg: dict, ws: WebSocket) -> None:
        """Never raises: any problem is logged and answered with {"type": "error"}."""
        try:
            await self._handle(player, msg, ws)
        except Exception:  # noqa: BLE001 - a bad message must never kill the socket
            log.exception("failed to handle %r in room %s", msg.get("type"), self.code)
            try:
                await ws.send_json({"type": "error", "message": "Сталася помилка на сервері. Спробуй ще раз"})
            except Exception:  # noqa: BLE001
                pass

    async def _handle(self, player: Player, msg: dict, ws: WebSocket) -> None:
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
            except (KeyError, ValueError, TypeError):  # never echo Python repr / raw client input
                await ws.send_json({"type": "error", "message": "Некоректне повідомлення"})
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
            self.config = MatchConfig.from_dict(msg.get("config"))  # validates type (dict) itself
        elif kind == "add_bot":
            self._require_host(player)
            used = {p.name for p in self.players}
            name = next((n for n in BOT_NAMES if n not in used), "Бот")
            self.add_player(name, is_bot=True)
        elif kind == "remove_player":
            self._require_host(player)
            if self.status != "lobby":
                raise GameError("Видаляти гравців можна лише в лобі")
            target = self.by_id(_opt_str(msg.get("player_id")) or "")
            if target is None or target.id == self.host_id:
                raise GameError("Не можна видалити цього гравця")
            self.players.remove(target)
            for ws in list(target.sockets):
                spawn(_close_quietly(ws, 4001))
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
            self._game().bid(player.seat, _strict_int(msg.get("value")))
        elif kind == "play":
            card = msg.get("card")
            mode = _opt_str(msg.get("seven_mode"))
            suit = _opt_str(msg.get("declared_suit"))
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
            self._game().play(player.seat, parsed, seven, declared)
        else:
            raise GameError("Невідомий тип повідомлення")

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
            spawn(self._save(data))
        self._schedule_next()
        self._watch_host()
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
            elif not current.connected:  # timer off, player offline: play for them (rules §9)
                self.turn_deadline = time.time() + OFFLINE_AUTO_SECONDS
                self._later(OFFLINE_AUTO_SECONDS, lambda: m.auto_action(seat))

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
        if self._host_task is not None:
            self._host_task.cancel()
            self._host_task = None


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
