"""FastAPI entrypoint: REST for rooms + WebSocket for live play. See docs/protocol.md."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import auth, history, memes
from app.auth import CurrentUser
from app.db import close_db, init_db
from app.rooms import RoomManager
from games.shanta.match import GameError

manager = RoomManager()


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
    await close_db()


app = FastAPI(title="Shanta", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(auth.router)
app.include_router(history.router)
app.include_router(memes.router)


class SessionOut(BaseModel):
    code: str
    player_id: str
    token: str


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "rooms": len(manager.rooms)}


@app.post("/api/rooms")
async def create_room(user: CurrentUser) -> SessionOut:
    room = manager.create()
    async with room.lock:
        p = room.add_player(user.display_name, user_id=user.id)
    return SessionOut(code=room.code, player_id=p.id, token=p.token)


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
            "status": room.status,
            "players": [{"name": p.name, "is_bot": p.is_bot, "user_id": p.user_id, "connected": p.connected} for p in room.players],
            "online": sum(1 for p in humans if p.sockets),
            "deal": None if m is None else {"index": m.deal_index + 1, "total": len(m.schedule)},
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
    return {"code": room.code, "status": room.status, "player_count": len(room.players)}


@app.post("/api/rooms/{code}/join")
async def join_room(code: str, user: CurrentUser) -> SessionOut:
    room = manager.get(code)
    if room is None:
        raise HTTPException(404, "Кімнату не знайдено")
    async with room.lock:
        existing = room.by_user(user.id)
        if existing is not None:  # rejoin, e.g. from another device
            return SessionOut(code=room.code, player_id=existing.id, token=existing.token)
        try:
            p = room.add_player(user.display_name, user_id=user.id)
        except GameError as e:
            raise HTTPException(409, str(e)) from e
        await room.broadcast()
    return SessionOut(code=room.code, player_id=p.id, token=p.token)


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
        await room.broadcast()
    try:
        while True:
            try:
                msg = json.loads(await ws.receive_text())
            except ValueError:
                continue
            if not isinstance(msg, dict):
                continue
            if room.by_id(player.id) is None:  # removed by host
                break
            await room.handle(player, msg, ws)
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        async with room.lock:
            player.sockets.discard(ws)
            await room.broadcast()
