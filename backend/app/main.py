"""FastAPI entrypoint: REST for rooms + WebSocket for live play. See docs/protocol.md."""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import os

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app import auth, history, memes, rooms
from app.auth import CurrentUser
from app.db import close_db, init_db
from app.rooms import RoomManager
from games.base import GameError
from games.registry import DEFAULT_GAME, catalog, get_game

log = logging.getLogger("shanta.main")
manager = RoomManager()
MAX_HOSTED_ROOMS = 5  # unfinished rooms one user may host at once
MAX_WS_MESSAGE = 16_000  # chars; real messages are < 300


def _reject_constant(name: str) -> float:
    raise ValueError(f"non-finite number {name}")  # Infinity / -Infinity / NaN are not JSON


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    async def janitor() -> None:
        while True:
            await asyncio.sleep(600)
            manager.cleanup()

    await init_db()
    await memes.load_meme_ids()
    task = asyncio.create_task(janitor())
    yield
    task.cancel()
    await rooms.drain_background()  # pending history saves / socket closes
    await close_db()


_dev_docs = os.getenv("DEV_DOCS") == "1"
app = FastAPI(
    title="Shanta",
    lifespan=lifespan,
    docs_url="/docs" if _dev_docs else None,
    redoc_url="/redoc" if _dev_docs else None,
    openapi_url="/openapi.json" if _dev_docs else None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.middleware("http")(memes.admin_guard)
app.include_router(auth.router)
app.include_router(history.router)
app.include_router(memes.router)
app.include_router(memes.admin)


@app.exception_handler(RequestValidationError)
async def validation_error(_: Request, __: RequestValidationError) -> JSONResponse:
    return JSONResponse({"detail": "Некоректні дані запиту"}, status_code=422)


class SessionOut(BaseModel):
    code: str
    player_id: str
    token: str
    game_id: str


class CreateRoomIn(BaseModel):
    game_id: str | None = None


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "rooms": len(manager.rooms)}


@app.get("/api/catalog")
async def game_catalog() -> list[dict]:
    return catalog()


@app.post("/api/rooms")
async def create_room(user: CurrentUser, body: CreateRoomIn | None = None) -> SessionOut:
    game = get_game((body.game_id if body else None) or DEFAULT_GAME)
    if game is None:
        raise HTTPException(404, "Гру не знайдено")
    if not game.available:
        raise HTTPException(409, "Ця гра ще недоступна")
    hosted = sum(
        1
        for r in manager.rooms.values()
        if r.status != "finished" and (h := r.by_id(r.host_id or "")) is not None and h.user_id == user.id
    )
    if hosted >= MAX_HOSTED_ROOMS:
        raise HTTPException(429, f"Забагато відкритих кімнат (максимум {MAX_HOSTED_ROOMS}). Заверши або покинь старі")
    room = manager.create(game)
    async with room.lock:
        p = room.add_player(user.display_name, user_id=user.id)
    return SessionOut(code=room.code, player_id=p.id, token=p.token, game_id=game.id)


@app.get("/api/me/rooms")
async def my_rooms(user: CurrentUser) -> list[dict]:
    """Rooms where this user still has a seat (lobby or game in progress) — for one-tap rejoin."""
    out = []
    for room in manager.rooms.values():
        me = room.by_user(user.id)
        if me is None or room.status == "finished":
            continue
        m = room.match
        humans = [p for p in room.players if not p.is_bot]
        out.append({
            "code": room.code,
            "game_id": room.game.id,
            "status": room.status,
            "players": [{"name": p.name, "is_bot": p.is_bot, "user_id": p.user_id, "connected": p.connected} for p in room.players],
            "online": sum(1 for p in humans if p.sockets),
            "deal": None if m is None else m.progress(),
            "score": None if m is None or me.seat is None else m.scores[me.seat],
            "last_activity": room.last_activity,
        })
    out.sort(key=lambda r: -r["last_activity"])
    return out


@app.get("/api/rooms/{code}")
async def room_info(code: str) -> dict:
    room = manager.get(code)
    if room is None:
        raise HTTPException(404, "Кімнату не знайдено")
    return {
        "code": room.code,
        "game_id": room.game.id,
        "status": room.status,
        "player_count": len(room.players),
        "max_players": room.game.max_players,
    }


@app.post("/api/rooms/{code}/join")
async def join_room(code: str, user: CurrentUser) -> SessionOut:
    room = manager.get(code)
    if room is None:
        raise HTTPException(404, "Кімнату не знайдено")
    async with room.lock:
        existing = room.by_user(user.id)
        if existing is not None:  # rejoin, e.g. from another device
            return SessionOut(code=room.code, player_id=existing.id, token=existing.token, game_id=room.game.id)
        try:
            p = room.add_player(user.display_name, user_id=user.id)
        except GameError as e:
            raise HTTPException(409, str(e)) from e
        await room.broadcast()
    return SessionOut(code=room.code, player_id=p.id, token=p.token, game_id=room.game.id)


@app.websocket("/ws/{code}")
async def ws_room(ws: WebSocket, code: str, token: str = "") -> None:
    room = manager.get(code)
    player = room.by_token(token) if room else None
    await ws.accept()
    if room is None or player is None:
        await ws.send_json({"type": "error", "message": "Сесія недійсна"})
        await ws.close(code=4004)
        return

    async with room.lock:
        player.sockets.add(ws)
        await room.presence_changed(player)
    pinger = asyncio.create_task(room.ping_loop(player, ws))  # RTT for latency compensation

    async def reply_error(text: str) -> None:
        await ws.send_json({"type": "error", "message": text})

    try:
        while True:
            message = await ws.receive()
            if message["type"] == "websocket.disconnect":
                break
            if room.by_id(player.id) is None:  # removed by host
                break
            text = message.get("text")
            if text is None:  # binary frame
                await reply_error("Підтримуються лише текстові JSON-повідомлення")
                continue
            if len(text) > MAX_WS_MESSAGE:
                await reply_error("Повідомлення завелике")
                continue
            try:
                msg = json.loads(text, parse_constant=_reject_constant)
            except (ValueError, RecursionError):
                await reply_error("Некоректний JSON")
                continue
            if not isinstance(msg, dict):
                await reply_error("Некоректне повідомлення")
                continue
            await room.handle(player, msg, ws)  # never raises (errors go back as {"type":"error"})
    except (WebSocketDisconnect, RuntimeError):
        pass
    except Exception:  # noqa: BLE001 - last resort: log, then clean up below
        log.exception("websocket loop failed in room %s", room.code)
    finally:
        pinger.cancel()
        async with room.lock:
            player.sockets.discard(ws)
            player.pings.pop(ws, None)
            await room.presence_changed(player)
