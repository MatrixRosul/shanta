"""Owner decisions: auto-move choice (rules §9), offline auto-move with the timer off, host transfer."""

import asyncio
import random

import app.rooms as rooms
from engine.cards import Card, Suit
from games.shanta.match import MatchConfig, ModeType, Phase, ShantaMatch
from games.shanta.trick import SevenMode as M
from tests.conftest import register

H, D, C, S = Suit.HEARTS, Suit.DIAMONDS, Suit.CLUBS, Suit.SPADES


def table(hands, trump, leader=0):
    m = ShantaMatch(len(hands), MatchConfig(modes=[ModeType.STANDARD]), rng=random.Random(0))
    m.hands = [[Card.parse(c) for c in h] for h in hands]
    m.trump = trump
    m.phase = Phase.PLAYING
    m.turn = leader
    m.bids = [0] * len(hands)
    return m


def last(m):
    return m.trick[-1]


# ------------------------------------------------------------------ auto_action choice


def test_auto_plays_lowest_non_trump_when_leading():
    m = table([["6H", "8C", "AD"], ["7H", "9C", "KD"]], trump=H)
    m.auto_action(0)
    assert last(m).card.code == "8C"  # 6♥ is lower but trump


def test_auto_plays_trump_only_if_nothing_else():
    m = table([["9C", "8D"], ["6H", "AH"]], trump=H)
    m.play(0, Card.parse("9C"))
    m.auto_action(1)  # no clubs: anything legal, only trumps in hand -> lowest trump
    assert last(m).card.code == "6H"


def test_auto_follows_suit_lowest():
    m = table([["9C", "8D"], ["AC", "7C", "6H"]], trump=H)
    m.play(0, Card.parse("9C"))
    m.auto_action(1)
    assert last(m).card.code == "7C"


def test_auto_no_trump_deal_plain_lowest():
    m = table([["9H", "6C", "8D"], ["7H", "9C", "KD"]], trump=None)
    m.auto_action(0)
    assert last(m).card.code == "6C"


def test_auto_only_seven_leading_with_trump():
    m = table([["7S"], ["7H"]], trump=D)
    m.auto_action(0)
    assert last(m).seven_mode is M.LEAD_HIGH_TRUMP


def test_auto_only_seven_leading_without_trump():
    m = table([["7S"], ["7H"]], trump=None)
    m.auto_action(0)
    assert last(m).seven_mode is M.LEAD_HIGH_SUIT and last(m).declared_suit is H


def test_auto_only_seven_following_dumps():
    m = table([["9C"], ["7S"]], trump=H)
    m.play(0, Card.parse("9C"))
    m.auto_action(1)
    assert last(m).seven_mode is M.DUMP


def test_auto_prefers_regular_card_over_seven():
    m = table([["7S", "AH"], ["7H", "9C"]], trump=H)
    m.auto_action(0)
    assert last(m).card.code == "AH"  # only trump besides 7♠ -> trump, never 7♠


# ------------------------------------------------------------------ room automation helpers


class FakeWS:
    def __init__(self):
        self.sent = []

    async def send_json(self, msg):
        self.sent.append(msg)

    async def close(self, code=1000):
        pass


async def _room_with_humans(n, connected=True):
    room = rooms.Room("TESTS")
    players = [room.add_player(f"p{i}", user_id=f"u{i}") for i in range(n)]
    if connected:
        for p in players:
            p.sockets.add(FakeWS())
    return room, players


# ------------------------------------------------------------------ offline auto-move


def test_offline_player_auto_move_when_timer_off(monkeypatch):
    monkeypatch.setattr(rooms, "OFFLINE_AUTO_SECONDS", 0.05)

    async def run():
        room, players = await _room_with_humans(2)
        room.config = MatchConfig.from_dict({"modes": ["plus"], "extra_mode_deals": 1, "turn_seconds": 0})
        async with room.lock:
            room._apply(players[0], "start", {})
            await room._changed()
        m = room.match
        cur = room.by_seat(m.turn)
        # online + timer off: nothing happens on its own
        await asyncio.sleep(0.15)
        assert room.by_seat(m.turn) is cur and room.turn_deadline is None

        ws = next(iter(cur.sockets))
        async with room.lock:  # current player goes offline
            cur.sockets.discard(ws)
            await room.presence_changed(cur)
        assert room.turn_deadline is not None
        async with room.lock:  # ...and is back before the 60 s (here 0.05 s) wait ends
            cur.sockets.add(ws)
            await room.presence_changed(cur)
        assert room.turn_deadline is None
        await asyncio.sleep(0.15)
        assert room.by_seat(m.turn) is cur and len(m.hands[cur.seat]) == 18

        async with room.lock:  # offline for good -> server plays for them
            cur.sockets.discard(ws)
            await room.presence_changed(cur)
        await asyncio.sleep(0.15)
        assert len(m.hands[cur.seat]) == 17
        room.shutdown()

    asyncio.run(run())


def test_timer_on_unchanged_by_presence(monkeypatch):
    monkeypatch.setattr(rooms, "OFFLINE_AUTO_SECONDS", 0.01)

    async def run():
        room, players = await _room_with_humans(2)
        room.config = MatchConfig.from_dict({"modes": ["plus"], "extra_mode_deals": 1, "turn_seconds": 30})
        async with room.lock:
            room._apply(players[0], "start", {})
            await room._changed()
        deadline = room.turn_deadline
        cur = room.by_seat(room.match.turn)
        async with room.lock:
            cur.sockets.clear()
            await room.presence_changed(cur)
        await asyncio.sleep(0.05)
        assert room.turn_deadline == deadline and len(room.match.hands[cur.seat]) == 18
        room.shutdown()

    asyncio.run(run())


# ------------------------------------------------------------------ host transfer


def test_host_transfer_in_lobby(monkeypatch):
    monkeypatch.setattr(rooms, "HOST_GRACE", 0.05)

    async def run():
        room, (a, b, c) = await _room_with_humans(3)
        async with room.lock:  # host reloads the page: back within the grace period -> stays host
            ws = next(iter(a.sockets))
            a.sockets.clear()
            await room.presence_changed(a)
            a.sockets.add(ws)
            await room.presence_changed(a)
        await asyncio.sleep(0.1)
        assert room.host_id == a.id

        async with room.lock:  # host leaves for good -> next connected human by seat (b)
            a.sockets.clear()
            await room.presence_changed(a)
        await asyncio.sleep(0.1)
        assert room.host_id == b.id
        assert next(iter(c.sockets)).sent[-1]["state"]["host_id"] == b.id  # broadcast

        async with room.lock:  # old host returns as a normal player
            a.sockets.add(FakeWS())
            await room.presence_changed(a)
        await asyncio.sleep(0.1)
        assert room.host_id == b.id

        async with room.lock:  # b leaves, c is offline too -> next connected after b is a (wraps)
            c.sockets.clear()
            await room.presence_changed(c)
            b.sockets.clear()
            await room.presence_changed(b)
        await asyncio.sleep(0.1)
        assert room.host_id == a.id
        room.shutdown()

    asyncio.run(run())


def test_no_host_transfer_during_play(monkeypatch):
    monkeypatch.setattr(rooms, "HOST_GRACE", 0.02)

    async def run():
        room, (a, b) = await _room_with_humans(2)
        room.config = MatchConfig.from_dict({"modes": ["plus"], "extra_mode_deals": 1, "turn_seconds": 30})
        async with room.lock:
            room._apply(a, "start", {})
            await room._changed()
            a.sockets.clear()
            await room.presence_changed(a)
        await asyncio.sleep(0.08)
        assert room.host_id == a.id
        room.shutdown()

    asyncio.run(run())


def test_host_transfer_over_websocket(client, monkeypatch):
    monkeypatch.setattr(rooms, "HOST_GRACE", 0.01)
    c = client
    h1, _ = register(c)
    h2, _ = register(c)
    s = c.post("/api/rooms", headers=h1).json()
    g = c.post(f"/api/rooms/{s['code']}/join", headers=h2).json()
    host_cm = c.websocket_connect(f"/ws/{s['code']}?token={s['token']}")
    host = host_cm.__enter__()
    host.receive_json()
    with c.websocket_connect(f"/ws/{s['code']}?token={g['token']}") as guest:
        assert guest.receive_json()["state"]["host_id"] == s["player_id"]
        host_cm.__exit__(None, None, None)
        for _ in range(20):
            st = guest.receive_json()["state"]
            if st["host_id"] == g["player_id"]:
                break
        assert st["host_id"] == g["player_id"]
        guest.send_json({"type": "add_bot"})  # new host can act
        while len(st["players"]) != 3:
            st = guest.receive_json()["state"]
