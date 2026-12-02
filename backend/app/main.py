"""FastAPI entrypoint: REST for rooms + WebSocket for live play. See docs/protocol.md."""

from __future__ import annotations

import asyncio
import contextlib
import json
import os

from fastapi import FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.rooms import RoomManager
from games.shanta.match import GameError

manager = RoomManager()


@contextlib.asynccontextmanager
async def lifespan(_: FastAPI):
    async def janitor() -> None:
        while True:
            await asyncio.sleep(600)
            manager.cleanup()

    task = asyncio.create_task(janitor())
    yield
    task.cancel()


app = FastAPI(title="Shanta", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("CORS_ORIGINS", "*").split(",")],
    allow_methods=["*"],
    allow_headers=["*"],
)


class NameIn(BaseModel):
    name: str = Field(min_length=1, max_length=24)


class SessionOut(BaseModel):
    code: str
    player_id: str
    token: str


@app.get("/api/health")
async def health() -> dict:
    return {"ok": True, "rooms": len(manager.rooms)}


@app.post("/api/rooms")
async def create_room(body: NameIn) -> SessionOut:
    room = manager.create()
    async with room.lock:
        p = room.add_player(body.name)
    return SessionOut(code=room.code, player_id=p.id, token=p.token)


@app.get("/api/rooms/{code}")
async def room_info(code: str) -> dict:
    room = manager.get(code)
    if room is None:
        raise HTTPException(404, "Кімнату не знайдено")
    return {"code": room.code, "status": room.status, "player_count": len(room.players)}


@app.post("/api/rooms/{code}/join")
async def join_room(code: str, body: NameIn) -> SessionOut:
    room = manager.get(code)
    if room is None:
        raise HTTPException(404, "Кімнату не знайдено")
    async with room.lock:
        try:
            p = room.add_player(body.name)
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
