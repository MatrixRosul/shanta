"""Accounts, profile, game history (docs/protocol.md v2)."""

import time

from tests.conftest import register


def test_register_login_logout(client):
    c = client
    h, user = register(c, "Тарас_1", "pass1234")
    assert user["display_name"] == "Тарас_1"
    assert c.get("/api/me", headers=h).json()["user"]["id"] == user["id"]

    r = c.post("/api/auth/register", json={"username": "тарас_1", "password": "whatever1"})
    assert r.status_code == 409  # case-insensitive uniqueness

    assert c.post("/api/auth/login", json={"username": "ТАРАС_1", "password": "nope123"}).status_code == 401
    r = c.post("/api/auth/login", json={"username": "ТАРАС_1", "password": "pass1234"})
    assert r.status_code == 200
    h2 = {"Authorization": f"Bearer {r.json()['auth_token']}"}

    assert c.post("/api/auth/logout", headers=h).json() == {"ok": True}
    assert c.get("/api/me", headers=h).status_code == 401
    assert c.get("/api/me", headers=h2).status_code == 200  # other session still valid


def test_validation(client):
    c = client
    assert c.post("/api/auth/register", json={"username": "ab", "password": "secret123"}).status_code == 400
    assert c.post("/api/auth/register", json={"username": "bad name", "password": "secret123"}).status_code == 400
    assert c.post("/api/auth/register", json={"username": "okname", "password": "123"}).status_code == 400
    assert c.get("/api/me").status_code == 401
    assert c.get("/api/me", headers={"Authorization": "Bearer junk"}).status_code == 401


def test_login_rate_limit(client):
    c = client
    register(c, "victim", "secret123")
    codes = [c.post("/api/auth/login", json={"username": "victim", "password": "wrong!!"}).status_code for _ in range(9)]
    assert codes[:8] == [401] * 8 and codes[8] == 429


def test_patch_display_name_used_in_rooms(client):
    c = client
    h, _ = register(c)
    assert c.patch("/api/me", json={"display_name": "  Макс   Р "}, headers=h).json()["user"]["display_name"] == "Макс Р"
    assert c.patch("/api/me", json={"display_name": ""}, headers=h).status_code == 400
    s = c.post("/api/rooms", headers=h).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        st = ws.receive_json()["state"]
        assert st["players"][0]["name"] == "Макс Р"


def test_rejoin_same_user_returns_same_player(client):
    c = client
    h1, _ = register(c)
    h2, _ = register(c)
    s = c.post("/api/rooms", headers=h1).json()
    a = c.post(f"/api/rooms/{s['code']}/join", headers=h2).json()
    b = c.post(f"/api/rooms/{s['code']}/join", headers=h2).json()
    assert a == b
    again = c.post(f"/api/rooms/{s['code']}/join", headers=h1).json()
    assert again["player_id"] == s["player_id"]


def _play_out(c, sessions):
    """Two humans play a 1-deal Plus match to the end."""
    socks = [c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") for s in sessions]
    wss = [cm.__enter__() for cm in socks]
    try:
        wss[0].send_json({"type": "set_config", "config": {"modes": ["plus"], "extra_mode_deals": 1, "turn_seconds": 0}})
        wss[0].send_json({"type": "start"})
        finished = [False, False]
        for _ in range(5000):
            for i, ws in enumerate(wss):
                if finished[i]:
                    continue
                m = ws.receive_json()
                if m["type"] != "state" or m["state"]["game"] is None:
                    continue
                st = m["state"]
                if st["status"] == "finished":
                    finished[i] = True
                    continue
                g = st["game"]
                if g["legal_plays"]:
                    ws.send_json({"type": "play", **g["legal_plays"][0]})
            if all(finished):
                break
        assert all(finished)
    finally:
        for cm in socks:
            cm.__exit__(None, None, None)


def test_finished_game_in_both_profiles_and_detail_access(client):
    c = client
    h1, u1 = register(c, "alice")
    h2, u2 = register(c, "bob")
    h3, _ = register(c, "eve")
    s1 = c.post("/api/rooms", headers=h1).json()
    s2 = c.post(f"/api/rooms/{s1['code']}/join", headers=h2).json()
    _play_out(c, [s1, s2])

    for _ in range(50):
        if c.get("/api/me/games", headers=h2).json()["total"]:
            break
        time.sleep(0.05)
    g1 = c.get("/api/me/games", headers=h1).json()
    g2 = c.get("/api/me/games", headers=h2).json()
    assert g1["total"] == g2["total"] == 1
    item = g1["items"][0]
    assert item["id"] == g2["items"][0]["id"]
    assert {p["user_id"] for p in item["players"]} == {u1["id"], u2["id"]}
    assert sum(p["is_me"] for p in item["players"]) == 1
    assert sorted(p["place"] for p in item["players"])[0] == 1

    detail = c.get(f"/api/games/{item['id']}", headers=h1).json()
    assert detail["schedule"] == [{"mode": "plus", "hand_size": 18}]
    assert len(detail["history"]) == 1 and detail["config"]["modes"] == ["plus"]
    assert c.get(f"/api/games/{item['id']}", headers=h3).status_code == 403
    assert c.get("/api/games/nope", headers=h1).status_code == 404

    stats = c.get("/api/me", headers=h1).json()["stats"]
    assert stats["games_played"] == 1 and stats["best_score"] == item["my_score"]
    assert stats["wins"] == (1 if item["my_place"] == 1 else 0)


def test_places_ranking():
    from app.history import places

    assert places([100, 100, 80]) == [1, 1, 3]
    assert places([-10, 50, 20]) == [3, 1, 2]


def test_my_active_rooms(client):
    c = client
    h, _ = register(c)
    h2, _ = register(c, "other_user")
    assert c.get("/api/me/rooms").status_code == 401
    assert c.get("/api/me/rooms", headers=h).json() == []
    s = c.post("/api/rooms", headers=h).json()
    c.post("/api/rooms", headers=h2)  # someone else's room is not listed
    rooms = c.get("/api/me/rooms", headers=h).json()
    assert [r["code"] for r in rooms] == [s["code"]]
    assert rooms[0]["status"] == "lobby" and rooms[0]["deal"] is None and rooms[0]["online"] == 0
    # rejoin by code returns the same seat
    again = c.post(f"/api/rooms/{s['code']}/join", headers=h).json()
    assert again["player_id"] == s["player_id"] and again["token"] == s["token"]
