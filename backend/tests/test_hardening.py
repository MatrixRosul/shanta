"""QA hardening: rate limits, token TTL, input validation, hidden admin API, WebSocket robustness."""

import asyncio
from datetime import timedelta
from types import SimpleNamespace

import pytest
from starlette.websockets import WebSocketDisconnect

import app.auth as auth
import app.rooms as rooms
from engine.cards import Card
from games.shanta.match import GameError, MatchConfig, Phase
from tests.conftest import register


def login(c, username, password="wrong!!", headers=None):
    return c.post("/api/auth/login", json={"username": username, "password": password}, headers=headers or {})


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


# ------------------------------------------------------------------ login rate limit


def test_rate_limit_not_bypassed_by_spaces_case_or_xff(client):
    c = client
    register(c, "victim", "secret123")
    variants = ["victim", " victim", "VICTIM ", "\tVictim", "victim  ", " ViCtIm ", "victim\n", " VICTIM"]
    for i, name in enumerate(variants):  # 8 failures, each with a different spelling and spoofed IP
        assert login(c, name, headers={"X-Forwarded-For": f"10.0.0.{i}"}).status_code == 401
    r = login(c, " Victim ", "secret123", headers={"X-Forwarded-For": "10.9.9.9"})
    assert r.status_code == 429  # locked per username even with the right password / new "IP"
    assert "Забагато" in r.json()["detail"]


def test_ip_secondary_limit(client):
    c = client
    for i in range(auth.LOGIN_MAX_FAILURES_IP):
        assert login(c, f"nobody{i}").status_code == 401
    assert login(c, "someone_else").status_code == 429


def test_long_username_rejected_fast_and_prune(client):
    c = client
    assert login(c, "x" * 65).status_code == 401
    assert not auth._failures  # no work, no state for junk
    login(c, "ghost")
    assert auth._failures
    later = auth.time.time() + auth.LOGIN_WINDOW + auth._PRUNE_EVERY + 1
    auth._prune(later)
    assert not auth._failures


def test_successful_login_after_few_failures(client):
    c = client
    register(c, "okuser", "secret123")
    for _ in range(3):
        login(c, "okuser")
    assert login(c, " OKUSER ", "secret123").status_code == 200


# ------------------------------------------------------------------ registration / rooms abuse


def test_registration_limit_per_ip(client):
    c = client
    for i in range(auth.REGISTER_MAX_PER_IP):
        register(c, f"reg{i}")
    r = c.post("/api/auth/register", json={"username": "reg_extra", "password": "secret123"})
    assert r.status_code == 429 and "реєстрацій" in r.json()["detail"]


def test_hosted_rooms_cap(client):
    c = client
    h, _ = register(c)
    import app.main as main

    for _ in range(main.MAX_HOSTED_ROOMS):
        assert c.post("/api/rooms", headers=h).status_code == 200
    r = c.post("/api/rooms", headers=h)
    assert r.status_code == 429 and "кімнат" in r.json()["detail"]
    h2, _ = register(c)
    assert c.post("/api/rooms", headers=h2).status_code == 200  # other users unaffected


# ------------------------------------------------------------------ token TTL


def test_token_older_than_ttl_is_invalid_and_deleted(client, monkeypatch):
    c = client
    h, _ = register(c)
    assert c.get("/api/me", headers=h).status_code == 200
    real_now = auth.utcnow
    monkeypatch.setattr(auth, "utcnow", lambda: real_now() + timedelta(days=181))
    r = c.get("/api/me", headers=h)
    assert r.status_code == 401 and "застаріла" in r.json()["detail"]
    monkeypatch.setattr(auth, "utcnow", real_now)
    r = c.get("/api/me", headers=h)
    assert r.status_code == 401 and "недійсна" in r.json()["detail"]  # row was deleted


def test_token_within_ttl_ok(client, monkeypatch):
    c = client
    h, _ = register(c)
    real_now = auth.utcnow
    monkeypatch.setattr(auth, "utcnow", lambda: real_now() + timedelta(days=179))
    assert c.get("/api/me", headers=h).status_code == 200


# ------------------------------------------------------------------ names


@pytest.mark.parametrize(
    "name",
    ["a\x00b", "bad‮name", "zero​width", "ź̂̃algo", "tab\x07", "soft­hyphen"],
)
def test_display_name_rejected(client, name):
    h, _ = register(client)
    r = client.patch("/api/me", json={"display_name": name}, headers=h)
    assert r.status_code == 400, name


@pytest.mark.parametrize("name", ["Макс", "👨‍👩‍👧 сім'я", "Zoë", "é́", "1️⃣ бот"])
def test_display_name_allowed(client, name):
    h, _ = register(client)
    r = client.patch("/api/me", json={"display_name": name}, headers=h)
    assert r.status_code == 200, (name, r.text)


@pytest.mark.parametrize("username", ["...", "-_-", "maкс", "pаssword", "aаb"])
def test_username_rejected(client, username):
    r = client.post("/api/auth/register", json={"username": username, "password": "secret123"})
    assert r.status_code == 400, username


def test_username_nfkc_and_existing_accounts_still_log_in(client):
    c = client
    # fullwidth "ｍａｘ１" normalises to "max1"
    r = c.post("/api/auth/register", json={"username": "ｍａｘ１", "password": "secret123"})
    assert r.status_code == 200 and r.json()["user"]["username"] == "max1"
    assert login(c, "max1", "secret123").status_code == 200
    assert login(c, "ＭＡＸ１", "secret123").status_code == 200
    assert c.post("/api/auth/register", json={"username": "MAX1", "password": "secret123"}).status_code == 409
    # a legacy row (created before the new rules) with a mixed-script name still logs in
    from app.db import User, sessionmaker

    async def legacy():
        async with sessionmaker()() as s:
            pw = auth._hasher.hash("secret123")
            s.add(User(username="maкс", username_lower="maкс", display_name="old", password_hash=pw))
            await s.commit()

    c.portal.call(legacy)
    assert login(c, " MAКС ", "secret123").status_code == 200


# ------------------------------------------------------------------ stats rounding


def test_avg_place_half_up(client):
    from app.db import Game, GamePlayer, User, sessionmaker, utcnow

    c = client
    h, me = register(c)

    async def seed():
        async with sessionmaker()() as s:
            for i, place in enumerate([2, 3, 3, 5]):
                g = Game(code=f"G{i}", started_at=utcnow(), players_count=5, deals_total=1, modes=[], config={},
                         schedule=[], history=[])
                g.players = [GamePlayer(seat=0, name="me", user_id=me["id"], is_bot=False, score=[1, 2, 2, 2][i],
                                        place=place)]
                s.add(g)
            await s.commit()

    c.portal.call(seed)
    stats = c.get("/api/me", headers=h).json()["stats"]
    assert stats["avg_place"] == 3.3  # 3.25 -> 3.3 (banker's rounding would give 3.2)
    assert stats["avg_score"] == 2  # 1.75 -> 2
    assert auth._half_up(2.5, "1") == 3 and auth._half_up(-2.5, "1") == -3


# ------------------------------------------------------------------ admin + docs hidden + 422


@pytest.mark.parametrize("method", ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"])
def test_admin_routes_look_like_unknown_routes(client, monkeypatch, method):
    monkeypatch.setenv("ADMIN_TOKEN", "test-admin")
    c = client
    unknown = c.request("GET", "/api/definitely-not-here")
    for headers in ({}, {"X-Admin-Token": "nope"}):
        for body in (None, "{not json", '{"caption": 1}'):
            r = c.request(method, "/api/admin/memes/x1", headers=headers, content=body)
            assert r.status_code == 404 and r.json() == unknown.json() == {"detail": "Not Found"}, (method, body)
    r = c.request(method, "/api/admin", headers={})
    assert r.status_code == 404


def test_docs_hidden(client):
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert client.get(path).status_code == 404


def test_validation_error_in_ukrainian(client):
    r = client.post("/api/auth/register", json={"username": 5})
    assert r.status_code == 422 and r.json() == {"detail": "Некоректні дані запиту"}
    r = client.post("/api/auth/login", content="{oops", headers={"Content-Type": "application/json"})
    assert r.status_code == 422 and r.json()["detail"] == "Некоректні дані запиту"


# ------------------------------------------------------------------ engine-side validation


@pytest.mark.parametrize("code", ["", " ", "S", "1S", "7X", "11S", "AHH", "ZZZ"])
def test_card_parse_rejects_garbage(code):
    with pytest.raises(ValueError):
        Card.parse(code)


def test_card_parse_ok():
    assert Card.parse(" 10d ").code == "10D"


@pytest.mark.parametrize(
    "cfg",
    [
        None, [], "x", {"modes": "standard"}, {"modes": [1]}, {"modes": []}, {"turn_seconds": True},
        {"turn_seconds": 45.0}, {"turn_seconds": "45"}, {"dark_multiplier": False}, {"dark_multiplier": 2.5},
        {"extra_mode_deals": True}, {"extra_mode_deals": "3"}, {"extra_mode_deals": 1.0}, {"max_deal_repeats": []},
    ],
)
def test_match_config_strict(cfg):
    with pytest.raises(GameError) as e:
        MatchConfig.from_dict(cfg)
    assert any("а" <= ch <= "я" for ch in str(e.value).lower())  # Ukrainian text


def test_match_config_valid():
    cfg = MatchConfig.from_dict({"modes": ["plus"], "extra_mode_deals": 3, "turn_seconds": 0, "dark_multiplier": 3})
    assert cfg.extra_mode_deals == 3 and cfg.turn_seconds == 0


# ------------------------------------------------------------------ WebSocket


def test_ws_bad_inputs_keep_socket_alive(client):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        st = state(ws)
        assert isinstance(st["server_now"], int) and st["server_now"] > 1_600_000_000_000
        bad = [
            '{"type": "set_config", "config": null}',
            '{"type": "set_config", "config": []}',
            '{"type": "set_config", "config": {"turn_seconds": Infinity}}',
            '{"type": "set_config", "config": {"turn_seconds": NaN}}',
            '{"type": "set_config", "config": {"turn_seconds": true}}',
            '{"type": "set_config"}',
            '{"type": "bid", "value": true}',
            '{"type": "play", "card": ""}',
            "[1, 2]",
            "not json",
            '{"type": "<script>"}',
            '{"type": "remove_player", "player_id": {"x": 1}}',
        ]
        for text in bad:
            ws.send_text(text)
            msg = error(ws)
            assert "<script>" not in msg and "Traceback" not in msg and "'" not in msg, (text, msg)
        ws.send_bytes(b"\x00\x01binary")
        assert "текстові" in error(ws)
        ws.send_json({"type": "add_bot"})  # still alive and working
        assert len(state(ws)["players"]) == 2
        ws.send_json({"type": "start"})
        g = state(ws)["game"]
        for _ in range(50):
            if g and (g["allowed_bids"] is not None or g["legal_plays"]):
                break
            g = state(ws)["game"]
        ws.send_json({"type": "bid", "value": 1.5})
        assert error(ws)
        ws.send_json({"type": "play", "card": "ZZ", "seven_mode": 5})
        assert error(ws)


def test_handle_never_raises(client, monkeypatch):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h).json()

    def boom(*_a, **_k):
        raise RuntimeError("secret internals")

    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        state(ws)
        monkeypatch.setattr(rooms.Room, "_apply", boom)
        ws.send_json({"type": "add_bot"})
        msg = error(ws)
        assert "secret" not in msg and "помилка" in msg
        monkeypatch.undo()
        ws.send_json({"type": "add_bot"})
        assert len(state(ws)["players"]) == 2


def test_host_only_actions_and_close_codes(client):
    c = client
    h1, _ = register(c)
    h2, _ = register(c)
    s = c.post("/api/rooms", headers=h1).json()
    g = c.post(f"/api/rooms/{s['code']}/join", headers=h2).json()

    with c.websocket_connect(f"/ws/{s['code']}?token=bogus") as bad:
        assert bad.receive_json()["type"] == "error"
        with pytest.raises(WebSocketDisconnect) as e:
            bad.receive_json()
        assert e.value.code == 4004

    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as host, \
         c.websocket_connect(f"/ws/{s['code']}?token={g['token']}") as guest:
        state(guest)
        for msg in ({"type": "start"}, {"type": "add_bot"}, {"type": "set_config", "config": {}},
                    {"type": "remove_player", "player_id": s["player_id"]}, {"type": "back_to_lobby"}):
            guest.send_json(msg)
            assert "хост" in error(guest)
        host.send_json({"type": "remove_player", "player_id": g["player_id"]})
        with pytest.raises(WebSocketDisconnect) as e:
            for _ in range(20):
                guest.receive_json()
        assert e.value.code == 4001


def test_join_finished_room_message():
    room = rooms.Room("ABCDE")
    room.match = SimpleNamespace(phase=Phase.FINISHED)
    with pytest.raises(GameError, match="завершилась"):
        room.add_player("x")


def test_broadcast_drops_slow_socket(monkeypatch):
    monkeypatch.setattr(rooms, "SEND_TIMEOUT", 0.05)

    class Slow:
        closed = None

        async def send_json(self, _):
            await asyncio.sleep(10)

        async def close(self, code=1000):
            Slow.closed = code

    class Fast:
        got = 0

        async def send_json(self, _):
            Fast.got += 1

    async def run():
        room = rooms.Room("SLOWW")
        a = room.add_player("a")
        b = room.add_player("b")
        slow, fast = Slow(), Fast()
        a.sockets.add(slow)
        b.sockets.add(fast)
        t = asyncio.get_running_loop().time()
        await room.broadcast()
        assert asyncio.get_running_loop().time() - t < 1
        assert slow not in a.sockets and fast in b.sockets and Fast.got == 1
        await rooms.drain_background()
        assert Slow.closed == 1000

    asyncio.run(run())
