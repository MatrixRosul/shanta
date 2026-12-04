"""Multi-game platform (docs/protocol.md «Платформа ігор (v3)»): registry, catalog, game_id, history, migration,
and a fake second game driven end-to-end by the generic app/rooms.py."""

from __future__ import annotations

import asyncio
import random
import sqlite3
import time
from dataclasses import dataclass

import pytest

import games.registry as registry
from app import db
from games.base import NO_STEP, GameError, GameModule, Step, strict_int
from tests.conftest import register

# ------------------------------------------------------------------ fake game: "high card" (tests only)

ROUNDS = 3


@dataclass
class HighCardConfig:
    turn_seconds: int = 0

    def to_dict(self) -> dict:
        return {"turn_seconds": self.turn_seconds}


class HighCardMatch:
    """Each round every seat picks one card from its hand in seat order; the highest card scores 1 point."""

    def __init__(self, n: int):
        self.n = n
        self.hands = [[r * 10 + s for r in range(1, ROUNDS + 1)] for s in range(n)]
        self.table: list[int | None] = [None] * n
        self.scores = [0] * n
        self.round = 0
        self.turn: int | None = 0
        self.log: list[dict] = []

    @property
    def finished(self) -> bool:
        return self.round >= ROUNDS

    @property
    def turn_seat(self) -> int | None:
        return self.turn

    def view(self, seat):
        return {
            "round": self.round,
            "turn_seat": self.turn,
            "hand": list(self.hands[seat]) if seat is not None else [],
            "seats": [{"seat": s, "score": self.scores[s], "card": self.table[s]} for s in range(self.n)],
        }

    def apply(self, seat, msg, *, at_ms):
        if msg.get("type") != "pick":
            raise GameError("Невідомий тип повідомлення")
        self._pick(seat, strict_int(msg.get("value")))

    def _pick(self, seat, value):
        if self.turn != seat:
            raise GameError("Зараз не твій хід")
        if value not in self.hands[seat]:
            raise GameError("Такої карти немає")
        self.hands[seat].remove(value)
        self.table[seat] = value
        self.turn = seat + 1 if seat + 1 < self.n else None

    def next_step(self):
        if self.finished:
            return NO_STEP
        if self.turn is None:
            return Step.pause(0.001)
        return Step.turn(self.turn)

    def advance(self):
        best = max(range(self.n), key=lambda s: self.table[s])
        self.scores[best] += 1
        self.log.append({"round": self.round, "winner": best})
        self.table = [None] * self.n
        self.round += 1
        self.turn = None if self.finished else 0

    def bot_action(self, seat, rng, *, at_ms):
        self._pick(seat, rng.choice(self.hands[seat]))

    def auto_action(self, seat, *, at_ms):
        self._pick(seat, min(self.hands[seat]))

    def progress(self):
        return {"index": self.round + 1, "total": ROUNDS}

    def history_record(self):
        return {"history": self.log}  # deals_total/modes/schedule fall back to empty defaults


class HighCard(GameModule):
    id = "highcard"
    title = "Старша карта"
    tagline = "Тестова гра"
    min_players = 2
    max_players = 3
    message_types = frozenset({"pick"})

    def default_config(self):
        return HighCardConfig()

    def config_from_dict(self, d):
        if not isinstance(d, dict):
            raise GameError("Некоректні налаштування гри")
        return HighCardConfig(strict_int(d.get("turn_seconds", 0)))

    def create_match(self, players, config):
        return HighCardMatch(players)


class Soon(HighCard):
    id = "soon"
    title = "Скоро"
    available = False


@pytest.fixture
def fake_games(monkeypatch):
    monkeypatch.setitem(registry.GAMES, "highcard", HighCard())
    monkeypatch.setitem(registry.GAMES, "soon", Soon())


def state(ws):
    while True:
        m = ws.receive_json()
        if m["type"] == "state":
            return m["state"]


def error(ws):
    while True:
        m = ws.receive_json()
        if m["type"] == "error":
            return m["message"]


def wait_games(c, h, query=""):
    for _ in range(60):
        r = c.get(f"/api/me/games{query}", headers=h).json()
        if r["total"]:
            return r
        time.sleep(0.05)
    return r


# ------------------------------------------------------------------ registry / catalog / rooms


def test_registry_and_catalog(client):
    assert registry.get_game("shanta") is registry.GAMES["shanta"]
    assert registry.get_game("nope") is None
    cat = client.get("/api/catalog").json()
    assert cat == [
        {"id": "shanta", "title": "Шанта", "tagline": cat[0]["tagline"], "min_players": 2, "max_players": 6, "available": True},
        {"id": "govno", "title": "Говно", "tagline": cat[1]["tagline"], "min_players": 2, "max_players": 6, "available": True},
    ]
    assert isinstance(cat[0]["tagline"], str) and cat[0]["tagline"]


def test_create_room_game_id(client, fake_games):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h).json()  # no body -> shanta (backwards compatible)
    assert s["game_id"] == "shanta"
    assert c.post("/api/rooms", headers=h, json={}).json()["game_id"] == "shanta"
    assert c.post("/api/rooms", headers=h, json={"game_id": "shanta"}).json()["game_id"] == "shanta"
    r = c.post("/api/rooms", headers=h, json={"game_id": "chess"})
    assert r.status_code == 404 and r.json()["detail"] == "Гру не знайдено"
    assert c.post("/api/rooms", headers=h, json={"game_id": "soon"}).status_code == 409
    assert c.post("/api/rooms", headers=h, json={"game_id": 5}).status_code == 422

    info = c.get(f"/api/rooms/{s['code']}").json()
    assert info == {"code": s["code"], "game_id": "shanta", "status": "lobby", "player_count": 1, "max_players": 6}
    hc = c.post("/api/rooms", headers=h, json={"game_id": "highcard"}).json()
    assert c.get(f"/api/rooms/{hc['code']}").json()["max_players"] == 3

    h2, _ = register(c)
    j = c.post(f"/api/rooms/{hc['code']}/join", headers=h2).json()
    assert j["game_id"] == "highcard"
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        assert state(ws)["game_id"] == "shanta"
    rooms_list = c.get("/api/me/rooms", headers=h).json()
    assert {r["game_id"] for r in rooms_list} == {"shanta", "highcard"}


# ------------------------------------------------------------------ fake game end-to-end


def test_second_game_end_to_end(client, fake_games):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h, json={"game_id": "highcard"}).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        st = state(ws)
        assert st["game_id"] == "highcard" and st["config"] == {"turn_seconds": 0}
        ws.send_json({"type": "pick", "value": 10})
        assert error(ws) == "Гра не почалась"
        ws.send_json({"type": "bid", "value": 1})  # Shanta message means nothing here
        assert error(ws) == "Невідомий тип повідомлення"
        ws.send_json({"type": "set_config", "config": {"turn_seconds": "x"}})
        assert error(ws) == "Очікується ціле число"
        ws.send_json({"type": "start"})
        assert "Потрібно 2–3 гравців" in error(ws)
        for _ in range(2):
            ws.send_json({"type": "add_bot"})
        while len(state(ws)["players"]) != 3:
            pass
        ws.send_json({"type": "add_bot"})
        assert error(ws) == "Кімната заповнена"  # max_players from the module
        ws.send_json({"type": "start"})

        checked_strict = False
        for _ in range(500):
            st = state(ws)
            if st["status"] == "finished":
                break
            g = st["game"]
            assert {x["player_id"] for x in g["seats"]} == {p["id"] for p in st["players"]}
            assert "turn_deadline" in g
            me = next(p for p in st["players"] if p["id"] == s["player_id"])
            if g["turn_seat"] == me["seat"]:
                if not checked_strict:  # first turn: no stale errors queued yet
                    checked_strict = True
                    ws.send_json({"type": "pick", "value": "10"})
                    assert error(ws) == "Очікується ціле число"  # strict ints, raw input never echoed
                ws.send_json({"type": "pick", "value": g["hand"][0]})
        assert st["status"] == "finished" and st["game"]["round"] == ROUNDS
        assert sum(x["score"] for x in st["game"]["seats"]) == ROUNDS

    r = wait_games(c, h, "?game_id=highcard")
    assert r["total"] == 1
    item = r["items"][0]
    assert item["game_id"] == "highcard" and item["players_count"] == 3
    assert item["deals_total"] == 0 and item["modes"] == []
    detail = c.get(f"/api/games/{item['id']}", headers=h).json()
    assert detail["config"] == {"turn_seconds": 0} and len(detail["history"]) == ROUNDS
    assert c.get("/api/me/games?game_id=shanta", headers=h).json() == {"items": [], "total": 0}

    me = c.get("/api/me", headers=h).json()
    assert me["stats"]["games_played"] == 1
    assert me["stats_by_game"]["highcard"]["games_played"] == 1
    assert me["stats_by_game"]["shanta"] == {
        "games_played": 0, "wins": 0, "best_score": None, "avg_score": None, "avg_place": None,
    }


def test_offline_auto_moves_drive_other_game(fake_games, monkeypatch):
    """Platform automation works through Match.next_step/advance/auto_action: everyone offline -> game ends."""
    import app.rooms as rooms

    monkeypatch.setattr(rooms, "OFFLINE_AUTO_SECONDS", 0.005)

    async def run():
        room = rooms.Room("HIGHC", registry.GAMES["highcard"])
        a = room.add_player("a", user_id="u1")
        room.add_player("b", user_id="u2")
        room.config = HighCardConfig(turn_seconds=0)
        async with room.lock:
            room._apply(a, "start", {})
            await room._changed()
        assert room.turn_deadline is not None  # both offline, timer off -> offline auto-move pending
        for _ in range(200):
            if room.status == "finished":
                break
            await asyncio.sleep(0.01)
        assert room.status == "finished" and room.match.hands == [[], []]
        room.shutdown()
        await rooms.drain_background()

    asyncio.run(run())


# ------------------------------------------------------------------ shanta history + filters


def test_shanta_history_has_game_id_and_filter(client):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        ws.send_json({"type": "set_config", "config": {"modes": ["plus"], "extra_mode_deals": 1, "turn_seconds": 0}})
        ws.send_json({"type": "add_bot"})
        ws.send_json({"type": "start"})
        for _ in range(2000):
            st = state(ws)
            if st["status"] == "finished":
                break
            g = st["game"]
            if g and g["legal_plays"]:
                ws.send_json({"type": "play", **g["legal_plays"][0]})
        assert st["status"] == "finished"
    r = wait_games(c, h, "?game_id=shanta")
    assert r["total"] == 1 and r["items"][0]["game_id"] == "shanta" and r["items"][0]["modes"] == ["plus"]
    assert c.get("/api/me/games", headers=h).json()["total"] == 1
    assert c.get("/api/me/games?game_id=unknown", headers=h).json() == {"items": [], "total": 0}
    me = c.get("/api/me", headers=h).json()
    assert set(me["stats_by_game"]) == {"shanta", "govno"}
    assert me["stats_by_game"]["shanta"] == me["stats"] and me["stats"]["games_played"] == 1


# ------------------------------------------------------------------ migration


OLD_SCHEMA = """
CREATE TABLE users (id VARCHAR(32) PRIMARY KEY, username VARCHAR(20) NOT NULL, username_lower VARCHAR(20) NOT NULL,
  display_name VARCHAR(24) NOT NULL, password_hash VARCHAR(255) NOT NULL, created_at DATETIME NOT NULL);
CREATE TABLE games (id VARCHAR(32) PRIMARY KEY, code VARCHAR(8) NOT NULL, started_at DATETIME NOT NULL,
  finished_at DATETIME NOT NULL, players_count INTEGER NOT NULL, deals_total INTEGER NOT NULL, modes JSON NOT NULL,
  config JSON NOT NULL, schedule JSON NOT NULL, history JSON NOT NULL);
CREATE TABLE game_players (id INTEGER PRIMARY KEY AUTOINCREMENT, game_id VARCHAR(32) NOT NULL REFERENCES games(id),
  seat INTEGER NOT NULL, name VARCHAR(24) NOT NULL, user_id VARCHAR(32) REFERENCES users(id), is_bot BOOLEAN NOT NULL,
  score INTEGER NOT NULL, place INTEGER NOT NULL);
INSERT INTO games VALUES ('g1', 'ABCDE', '2026-01-01 10:00:00', '2026-01-01 11:00:00', 2, 1, '["plus"]', '{}', '[]', '[]');
"""


def test_migration_adds_game_type_to_old_schema(tmp_path):
    path = tmp_path / "old.db"
    con = sqlite3.connect(path)
    con.executescript(OLD_SCHEMA)
    con.commit()
    con.close()

    async def run():
        for _ in range(2):  # idempotent
            await db.init_db(f"sqlite+aiosqlite:///{path}")
            async with db.sessionmaker()() as session:
                game = await session.get(db.Game, "g1")
                assert game.game_type == "shanta"
            await db.close_db()

    asyncio.run(run())
    con = sqlite3.connect(path)
    indexes = {r[1] for r in con.execute("PRAGMA index_list('games')")}
    con.close()
    assert "ix_games_game_type" in indexes


def test_fake_game_bot_selfplay():
    """Sanity for the fixture itself: driving it like the platform does terminates."""
    m = HighCard().create_match(2, HighCardConfig())
    rng = random.Random(1)
    while not m.finished:
        step = m.next_step()
        if step.kind == "pause":
            m.advance()
        else:
            m.bot_action(step.seat, rng, at_ms=0)
    assert sum(m.scores) == ROUNDS
