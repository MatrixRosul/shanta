"""End-to-end: REST + WebSocket, host plays a full match against bots."""

import pytest
from fastapi.testclient import TestClient

import app.rooms as rooms
from app.main import app


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(rooms, "TRICK_PAUSE", 0.001)
    monkeypatch.setattr(rooms, "DEAL_PAUSE", 0.001)
    monkeypatch.setattr(rooms, "BOT_DELAY", (0.001, 0.002))


def test_join_errors():
    c = TestClient(app)
    assert c.post("/api/rooms/ZZZZZ/join", json={"name": "x"}).status_code == 404
    assert c.post("/api/rooms", json={"name": ""}).status_code == 422


def test_full_game_vs_bots():
    c = TestClient(app)
    s = c.post("/api/rooms", json={"name": "Макс"}).json()
    friend = c.post(f"/api/rooms/{s['code']}/join", json={"name": "Друг"}).json()
    assert c.get(f"/api/rooms/{s['code']}").json()["player_count"] == 2

    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws, \
         c.websocket_connect(f"/ws/{s['code']}?token={friend['token']}") as ws2:

        def state(sock):
            while True:
                m = sock.receive_json()
                if m["type"] == "state":
                    return m["state"]
                assert m["type"] != "error", m

        st = state(ws)
        assert st["status"] == "lobby" and st["me"] == s["player_id"]
        ws2.send_json({"type": "start"})
        err = ws2.receive_json()
        while err["type"] != "error":
            err = ws2.receive_json()
        ws2.close()

        ws.send_json({"type": "set_config", "config": {"modes": ["standard", "dark", "plus"], "turn_seconds": 0}})
        ws.send_json({"type": "remove_player", "player_id": friend["player_id"]})
        ws.send_json({"type": "add_bot"})
        ws.send_json({"type": "add_bot"})
        ws.send_json({"type": "start"})
        seen_phases = set()
        for _ in range(20000):
            st = state(ws)
            g = st["game"]
            if g is None:
                continue
            assert [p["seat"] for p in st["players"]] == [0, 1, 2]
            seen_phases.add(g["phase"])
            if st["status"] == "finished":
                break
            if g["allowed_bids"]:
                ws.send_json({"type": "bid", "value": g["allowed_bids"][0]})
            elif g["legal_plays"]:
                ws.send_json({"type": "play", **g["legal_plays"][-1]})
        assert st["status"] == "finished"
        assert g["winners"] and len(g["history"]) == g["deals_total"] == 23 + 1 + 1
        assert {"bidding", "playing", "trick_complete", "deal_complete", "finished"} <= seen_phases


def test_stickers_whitelist():
    c = TestClient(app)
    s = c.post("/api/rooms", json={"name": "Макс"}).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        assert ws.receive_json()["type"] == "state"
        ws.send_json({"type": "react", "sticker": "nope"})
        assert ws.receive_json() == {"type": "error", "message": "Невідомий стікер"}
        ws.send_json({"type": "react", "sticker": "lol"})
        assert ws.receive_json() == {"type": "reaction", "player_id": s["player_id"], "sticker": "lol"}
