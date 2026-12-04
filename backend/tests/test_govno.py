"""«Говно» (docs/rules/govno.md, docs/protocol.md «Говно» + «Пінг»): engine, module, platform reaction
scheduling, ping/RTT latency compensation, and an end-to-end WebSocket game with bots."""

from __future__ import annotations

import asyncio
import random
import time
from collections import Counter

import pytest

import app.rooms as rooms
from engine.cards import Card, cards
from games.base import GameError
from games.govno.engine import GovnoGame, Phase, match_kind
from games.govno.module import GOVNO, GovnoConfig, GovnoMatch
from games.registry import GAMES
from tests.conftest import register


def rig(m: GovnoGame, decks: list[list[str]], pile: list[str] = (), turn: int = 0) -> GovnoGame:
    """Set decks (codes, last = top card), the pile and whose turn it is."""
    m.decks = [cards(*d) for d in decks]
    m.pile = cards(*pile)
    m.turn = turn
    m.phase = Phase.PLAYING
    return m


def game(n: int, seed: int = 1) -> GovnoMatch:
    return GovnoMatch(n, GovnoConfig(), random.Random(seed))


# ------------------------------------------------------------------ deal / match detection


@pytest.mark.parametrize(("n", "each", "aside"), [(2, 18, 0), (3, 12, 0), (4, 9, 0), (5, 7, 1), (6, 6, 0)])
def test_deal_sizes(n, each, aside):
    m = game(n)
    assert [len(d) for d in m.decks] == [each] * n and len(m.aside) == aside
    every = [c for d in m.decks for c in d] + m.aside
    assert len(set(every)) == 36
    assert m.pile == [] and m.phase is Phase.PLAYING and 0 <= m.turn < n


def test_first_player_is_random():
    assert len({game(4, seed).turn for seed in range(40)}) == 4


def test_match_kind():
    six_h, nine_h, six_s, nine_c = cards("6H", "9H", "6S", "9C")
    assert match_kind(None, six_h) is None  # empty table: never a match
    assert match_kind(six_h, nine_h) == "suit"
    assert match_kind(six_h, six_s) == "rank"
    assert match_kind(six_h, Card.parse("6H")) == "both"
    assert match_kind(six_h, nine_c) is None


# ------------------------------------------------------------------ throwing, turns


def test_throw_no_match_passes_turn_and_validates():
    m = rig(game(3), [["7C", "6H"], ["8D", "9S"], ["KC", "AD"]], turn=0)
    with pytest.raises(GameError, match="не твій хід"):
        m.throw(1)
    m.throw(0)
    assert [c.code for c in m.pile] == ["6H"] and m.turn == 1 and m.phase is Phase.PLAYING and m.seq == 1
    m.throw(1)  # 9S on 6H: no match
    assert m.turn == 2 and m.phase is Phase.PLAYING


def test_turn_skips_players_who_are_out():
    m = rig(game(4), [["6H"], ["7C", "8D"], ["10S", "JS"], ["QC", "KD"]], turn=0)
    m.throw(0)  # last card, no match -> out
    assert m.out[0] and m.places[0] == 1 and m.turn == 1
    m.throw(1)  # 8D on 6H: no match
    m.throw(2)  # JS on 8D
    m.throw(3)  # KD on JS
    assert m.turn == 1  # seat 0 skipped


# ------------------------------------------------------------------ reaction


def test_last_slapper_takes_pile_and_deck_is_reshuffled():
    own = ["6C", "7C", "8C", "9C", "10C", "JC", "QC", "KC", "AC", "6S", "7S", "8S"]
    m = rig(game(3, seed=7), [["AD", "6H"], own, ["9D", "10D", "QH"]], pile=["7D", "8H", "9H"], turn=2)
    m.throw(2)  # QH on 9H: suit match
    assert m.phase is Phase.REACTION and m.match == "suit" and m.turn_seat is None
    assert m.view(0)["match"] == "suit" and m.view(0)["can_slap"] and not m.view(0)["can_throw"]
    pile = list(m.pile)
    m.slap(0, 1000)
    m.slap(2, 1100)
    assert m.phase is Phase.REACTION and [s for s in m.view(None)["slaps"]] == [0, 2]
    assert not m.view(0)["can_slap"] and m.view(1)["can_slap"]
    m.slap(0, 1500)  # second slap from the same seat is ignored
    m.slap(1, 1200)
    assert m.phase is Phase.COLLECT and m.pile == [] and m.turn == 1
    assert m.last_take == {"seq": m.seq, "seat": 1, "count": 4, "reason": "last"}
    deck = m.decks[1]
    old = cards(*own)
    assert Counter(deck) == Counter(old + pile)
    assert deck != old + pile and deck != pile + old  # the whole deck is reshuffled, not appended
    assert m.history == [{"seat": 1, "count": 4, "reason": "last"}]
    m.advance()
    assert m.phase is Phase.PLAYING and m.turn_seat == 1  # the taker throws next


def test_compensated_time_beats_arrival_order():
    m = rig(game(2), [["7C", "6H"], ["8D", "6S"]], turn=0)
    m.throw(0)
    m.throw(1)  # 6S on 6H: rank match
    assert m.match == "rank"
    m.slap(0, 5000)  # arrives first but its compensated time is later
    m.slap(1, 4900)
    assert m.last_take["seat"] == 0 and m.view(None)["slaps"] == []


def test_forced_slap_is_last_and_ties_are_random():
    m = rig(game(3), [["7C", "6H"], ["8D", "6S"], ["9C", "10C"]], turn=0)
    m.throw(0)
    m.throw(1)
    m.slap(2, 9000)
    m.slap(1, 1, forced=True)  # offline / timed out: last regardless of time
    m.slap(0, 9999)
    assert m.last_take["seat"] == 1

    takers = set()
    for seed in range(30):
        m = rig(game(3, seed), [["7C", "6H"], ["8D", "6S"], ["9C", "10C"]], turn=0)
        m.throw(0)
        m.throw(1)
        m.slap(0, 100)
        m.slap(1, 300)
        m.slap(2, 300)
        takers.add(m.last_take["seat"])
    assert takers == {1, 2}


def test_false_slap_first_false_slapper_takes():
    m = rig(game(3), [["7C", "6H"], ["8D", "9S"], ["JC", "10C"]], turn=0)
    m.throw(0)
    m.throw(1)  # 9S on 6H: no match
    m.slap(2, 100)
    assert m.phase is Phase.COLLECT and m.last_take["reason"] == "false_slap" and m.last_take["seat"] == 2
    assert len(m.decks[2]) == 4 and m.turn == 2
    m.slap(0, 101)  # during the collect pause: ignored
    assert m.last_take["seat"] == 2 and len(m.decks[0]) == 1


def test_slap_on_empty_table_ignored():
    m = rig(game(2), [["7C", "6H"], ["8D", "9S"]], turn=0)
    seq = m.seq
    m.slap(1, 100)
    assert m.phase is Phase.PLAYING and m.seq == seq and m.last_take is None and m.turn == 0


def test_last_card_with_match_stays_in_and_can_come_back():
    m = rig(game(3), [["6H"], ["8D", "9S"], ["JC", "10C", "7H"]], pile=["7D"], turn=2)
    m.throw(2)  # 7H on 7D: match; seat 2 still has cards
    m.slap(2, 1)
    m.slap(1, 2)
    m.slap(0, 3)  # seat 0 is last
    m.advance()
    assert m.turn == 0 and len(m.decks[0]) == 3
    # now seat 0 throws everything; craft its last card matching the pile
    m = rig(game(3), [["6H"], ["8D", "9S"], ["JC", "10C"]], pile=["9H"], turn=0)
    m.throw(0)  # last card, match -> not out yet
    assert m.phase is Phase.REACTION and not m.out[0] and m.decks[0] == [] and 0 in m.reactors
    assert m.view(0)["can_slap"]
    m.slap(1, 1)
    m.slap(2, 2)
    m.slap(0, 3)  # took the pile back: stays in
    assert not m.out[0] and len(m.decks[0]) == 2 and m.turn == 0


def test_last_card_with_match_not_last_goes_out():
    m = rig(game(3), [["6H"], ["8D", "9S"], ["JC", "10C"]], pile=["9H"], turn=0)
    m.throw(0)
    m.slap(0, 1)
    m.slap(2, 2)
    m.slap(1, 3)
    assert m.out[0] and m.places[0] == 1 and m.scores[0] == 2 and m.turn == 1
    with pytest.raises(GameError, match="вийшов"):
        m.slap(0, 4)


def test_finish_places_and_scores():
    m = rig(game(3), [["6H"], ["8D", "9S"], ["JC"]], turn=0)
    m.throw(0)  # out, 1st
    m.throw(1)  # 9S on 6H
    m.throw(2)  # JC on 9S: last card, no match -> out, 2nd; one left -> finished
    assert m.finished and m.places == [1, 3, 2] and m.scores == [2, 0, 1]
    v = m.view(1)
    assert v["phase"] == "finished" and v["places"] == [1, 3, 2] and not v["can_slap"] and not v["can_throw"]
    with pytest.raises(GameError):
        m.throw(1)


def test_finish_after_reaction():
    m = rig(game(2), [["6H"], ["8D", "9S"]], pile=["9H"], turn=0)
    m.throw(0)
    m.slap(0, 1)
    m.slap(1, 2)  # seat 1 takes; seat 0 had no cards -> out; one left -> finished
    assert m.finished and m.places == [1, 2] and m.scores == [1, 0]
    assert m.history_record()["history"] == [{"seat": 1, "count": 2, "reason": "last"}]


def test_view_hides_cards_and_has_contract_fields():
    m = game(4)
    v = m.view(m.turn)
    assert set(v) == {
        "phase", "seq", "turn_seat", "pile", "match", "slaps", "seats", "last_take", "can_throw", "can_slap",
        "scores", "places",
    }
    assert v["can_throw"] and v["pile"] == [] and v["places"] is None
    assert v["seats"][0] == {"seat": 0, "card_count": 9, "out": False, "place": None}
    assert not m.view(None)["can_throw"] and not m.view(None)["can_slap"]


def test_apply_rejects_garbage():
    m = game(2)
    other = 1 - m.turn
    with pytest.raises(GameError, match="Невідомий"):
        m.apply(m.turn, {"type": "bid"}, at_ms=0)
    with pytest.raises(GameError, match="не твій хід"):
        m.apply(other, {"type": "throw"}, at_ms=0)
    m.apply(m.turn, {"type": "throw", "card": "AS"}, at_ms=0)  # extra fields ignored, top card thrown


@pytest.mark.parametrize("n", range(2, 7))
def test_bot_selfplay_terminates(n):
    m = game(n, seed=n)
    rng = random.Random(n)
    t = 0
    while not m.finished:
        step = m.next_step()
        t += 1
        if step.kind == "pause":
            m.advance()
        elif step.kind == "turn":
            m.bot_action(step.seat, rng, at_ms=t)
        else:
            assert step.kind == "concurrent" and step.seats and step.key == ("reaction", m.reaction_id)
            m.bot_action(rng.choice(step.seats), rng, at_ms=t)
        assert t < 20000
    assert sorted(m.places) == list(range(1, n + 1))
    assert sorted(m.scores) == list(range(n))


# ------------------------------------------------------------------ module


def test_module_metadata_and_config():
    assert GAMES["govno"] is GOVNO and GOVNO.title == "Говно" and GOVNO.message_types == {"throw", "slap"}
    assert (GOVNO.min_players, GOVNO.max_players, GOVNO.available) == (2, 6, True)
    assert GOVNO.config_to_dict(GOVNO.default_config()) == {"turn_seconds": 10}
    for ok in (0, 5, 60, 30):
        assert GOVNO.turn_seconds(GOVNO.config_from_dict({"turn_seconds": ok})) == ok
    assert GOVNO.config_from_dict({}).turn_seconds == 10
    for bad in (4, 61, -1, "10", True, 10.0, None):
        with pytest.raises(GameError, match="Таймер ходу"):
            GOVNO.config_from_dict({"turn_seconds": bad})
    for bad in (None, [], "x", 5):
        with pytest.raises(GameError, match="Некоректні налаштування"):
            GOVNO.config_from_dict(bad)
    m = GOVNO.create_match(3, GovnoConfig(turn_seconds=20))
    rec = m.history_record()
    assert rec == {"deals_total": 0, "modes": [], "config": {"turn_seconds": 20}, "history": []}


# ------------------------------------------------------------------ platform: reaction scheduling


class FakeWS:
    def __init__(self):
        self.sent: list[dict] = []

    async def send_json(self, msg):
        self.sent.append(msg)

    async def close(self, code=1000):
        pass


async def _room(humans: int, bots: int = 0, turn_seconds: float = 0) -> tuple[rooms.Room, list[rooms.Player]]:
    room = rooms.Room("GOVNO", GOVNO)
    players = [room.add_player(f"p{i}", user_id=f"u{i}") for i in range(humans)]
    for i in range(bots):
        players.append(room.add_player(f"b{i}", is_bot=True))
    for p in players[:humans]:
        p.sockets.add(FakeWS())
    room.config = GovnoConfig(turn_seconds=turn_seconds)  # type: ignore[arg-type] - sub-second for tests
    async with room.lock:
        room._apply(players[0], "start", {})
    return room, players


async def _set_match(room: rooms.Room, m: GovnoMatch) -> None:
    async with room.lock:
        room.match = m
        await room._changed()


async def _wait(cond, timeout: float = 2.0) -> None:
    end = time.monotonic() + timeout
    while not cond():
        assert time.monotonic() < end, "timed out"
        await asyncio.sleep(0.005)


def _reaction_match(n: int) -> GovnoMatch:
    """Seat 0 throws 6S onto 6H -> reaction for everyone."""
    m = game(n)
    return rig(m, [["7C", "6S"]] + [["8D", "9D"]] * (n - 1), pile=["6H"], turn=0)  # type: ignore[return-value]


def test_bots_slap_and_human_slap_resolves_reaction():
    async def run():
        room, players = await _room(1, bots=2)
        m = _reaction_match(3)
        await _set_match(room, m)
        await room.handle(players[0], {"type": "throw"}, next(iter(players[0].sockets)))
        assert m.phase is Phase.REACTION and room.turn_deadline is None  # timer off: no deadline
        await _wait(lambda: len(m.slaps) == 2)  # both bots slapped on their own
        assert m.phase is Phase.REACTION  # the online human is awaited (timer off)
        await asyncio.sleep(0.05)
        assert m.phase is Phase.REACTION
        await room.handle(players[0], {"type": "slap"}, next(iter(players[0].sockets)))
        assert m.last_take["seat"] == 0  # the human was last
        await _wait(lambda: m.phase is Phase.PLAYING)
        room.shutdown()

    asyncio.run(run())


def test_offline_human_slaps_last_immediately_and_disconnect_reschedules():
    async def run():
        room, players = await _room(3)
        m = _reaction_match(3)
        await _set_match(room, m)
        a, b, c = players
        await room.handle(a, {"type": "throw"}, next(iter(a.sockets)))
        await room.handle(a, {"type": "slap"}, next(iter(a.sockets)))
        await room.handle(b, {"type": "slap"}, next(iter(b.sockets)))
        await asyncio.sleep(0.03)
        assert m.phase is Phase.REACTION  # c is online, timer off: wait
        async with room.lock:  # c drops during the reaction -> counts as last right away
            c.sockets.clear()
            await room.presence_changed(c)
        await _wait(lambda: m.last_take is not None)
        assert m.last_take == {"seq": m.last_take["seq"], "seat": 2, "count": 2, "reason": "last"}
        room.shutdown()

    asyncio.run(run())


def test_reaction_timeout_counts_as_last_and_deadline_is_kept():
    async def run():
        room, players = await _room(2, bots=1, turn_seconds=0.15)
        m = _reaction_match(3)
        await _set_match(room, m)
        a, b, _ = players
        assert room.turn_deadline is not None  # playing phase: the thrower's deadline
        await room.handle(a, {"type": "throw"}, next(iter(a.sockets)))
        deadline = room.turn_deadline
        assert deadline is not None and m.phase is Phase.REACTION
        await room.handle(a, {"type": "slap"}, next(iter(a.sockets)))
        assert room.turn_deadline == deadline  # same window: deadline not reset by other slaps
        assert room.state_for(a)["game"]["turn_deadline"] == int(deadline * 1000)
        await _wait(lambda: m.last_take is not None)
        assert m.last_take["seat"] == b.seat  # b never slapped: timed out -> last
        room.shutdown()

    asyncio.run(run())


def test_bots_and_offline_human_drive_a_whole_game(monkeypatch):
    monkeypatch.setattr(rooms, "OFFLINE_AUTO_SECONDS", 0.001)

    async def run():
        room, players = await _room(1, bots=3)
        players[0].sockets.clear()  # the only human is offline: auto-throws, always "slaps last"
        async with room.lock:
            await room._changed()
        await _wait(lambda: room.status == "finished", timeout=30)
        assert sorted(room.match.places) == [1, 2, 3, 4]
        room.shutdown()
        await rooms.drain_background()

    asyncio.run(run())


# ------------------------------------------------------------------ ping / RTT


def test_pong_updates_rtt_and_bad_pong_ignored():
    async def run():
        room, players = await _room(2)
        a = players[0]
        ws = next(iter(a.sockets))
        a.pings[ws] = {1000: time.monotonic() - 0.2}
        for bad in ({"type": "pong"}, {"type": "pong", "t": "1000"}, {"type": "pong", "t": True},
                    {"type": "pong", "t": 999}, {"type": "pong", "t": 1000.0}):
            await room.handle(a, bad, ws)
        assert a.rtt_ms is None and ws.sent == []  # silently ignored, no error, not forwarded
        await room.handle(a, {"type": "pong", "t": 1000}, ws)
        assert 190 <= a.rtt_ms <= 400
        await room.handle(a, {"type": "pong", "t": 1000}, ws)  # replay: ignored
        first = a.rtt_ms
        a.pings[ws] = {2000: time.monotonic() - 5}  # huge sample is clamped, then smoothed
        await room.handle(a, {"type": "pong", "t": 2000}, ws)
        assert a.rtt_ms == pytest.approx(first + rooms.RTT_ALPHA * (rooms.MAX_RTT_MS - first), abs=1)
        room.shutdown()

    asyncio.run(run())


def test_rtt_compensation_decides_the_last_slapper():
    """b's slap arrives after a's, but b has a 400 ms RTT: compensated, b slapped first -> a is last."""

    async def run():
        room, players = await _room(2)
        a, b = players
        m = rig(game(2), [["7C", "6S"], ["8D", "9D"]], pile=["6H"], turn=0)
        await _set_match(room, m)  # type: ignore[arg-type]
        await room.handle(a, {"type": "throw"}, next(iter(a.sockets)))
        b.rtt_ms = 400.0
        await room.handle(a, {"type": "slap"}, next(iter(a.sockets)))
        await room.handle(b, {"type": "slap"}, next(iter(b.sockets)))
        assert m.last_take["seat"] == a.seat
        room.shutdown()

    asyncio.run(run())


def test_ping_over_websocket(client, monkeypatch):
    monkeypatch.setattr(rooms, "PING_FIRST", 0.0)
    monkeypatch.setattr(rooms, "PING_INTERVAL", 0.05)
    from app.main import manager

    h, _ = register(client)
    s = client.post("/api/rooms", headers=h, json={"game_id": "govno"}).json()
    with client.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        ping = next(m for m in iter(ws.receive_json, None) if m["type"] == "ping")
        assert isinstance(ping["t"], int) and set(ping) == {"type", "t"}
        ws.send_json({"type": "pong", "t": "nope"})  # ignored, no error
        ws.send_json({"type": "pong", "t": ping["t"]})
        ws.send_json({"type": "react", "sticker": "???"})
        msg = next(m for m in iter(ws.receive_json, None) if m["type"] == "error")
        assert msg["message"] == "Невідомий стікер"  # the first error is the sticker one: bad pong was silent
        player = manager.get(s["code"]).by_token(s["token"])
        assert player.rtt_ms is not None and 0 <= player.rtt_ms < rooms.MAX_RTT_MS


# ------------------------------------------------------------------ end-to-end over WebSocket


def _state(ws):
    while True:
        m = ws.receive_json()
        if m["type"] == "state":
            return m["state"]


def test_govno_end_to_end_with_bots(client):
    c = client
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h, json={"game_id": "govno"}).json()
    assert s["game_id"] == "govno"
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        st = _state(ws)
        assert st["game_id"] == "govno" and st["config"] == {"turn_seconds": 10} and st["game"] is None
        ws.send_json({"type": "slap"})
        while True:
            m = ws.receive_json()
            if m["type"] == "error":
                assert m["message"] == "Гра не почалась"
                break
        ws.send_json({"type": "set_config", "config": {"turn_seconds": 61}})
        while (m := ws.receive_json())["type"] != "error":
            pass
        assert "Таймер ходу" in m["message"]
        ws.send_json({"type": "set_config", "config": {"turn_seconds": 5}})
        for _ in range(2):
            ws.send_json({"type": "add_bot"})
        while len(_state(ws)["players"]) != 3:
            pass
        ws.send_json({"type": "start"})

        seen = set()
        last_key = None
        for _ in range(50000):
            st = _state(ws)
            if st["status"] == "finished":
                break
            g = st["game"]
            if g is None:
                continue
            seen.add(g["phase"])
            assert {x["player_id"] for x in g["seats"]} == {p["id"] for p in st["players"]}
            assert "turn_deadline" in g
            if g["can_throw"]:
                assert g["turn_deadline"] is not None  # timer on: my deadline as the thrower
            key = (g["seq"], g["phase"])
            if key == last_key:
                continue
            last_key = key
            if g["can_throw"]:
                ws.send_json({"type": "throw"})
            elif g["phase"] == "reaction" and g["can_slap"]:
                ws.send_json({"type": "slap"})
        assert st["status"] == "finished"
        g = st["game"]
        assert g["phase"] == "finished" and sorted(g["places"]) == [1, 2, 3]
        assert sorted(g["scores"]) == [0, 1, 2]
        assert {"playing", "reaction"} <= seen

    for _ in range(60):
        r = c.get("/api/me/games?game_id=govno", headers=h).json()
        if r["total"]:
            break
        time.sleep(0.05)
    assert r["total"] == 1
    item = r["items"][0]
    assert item["game_id"] == "govno" and item["players_count"] == 3 and item["deals_total"] == 0
    detail = c.get(f"/api/games/{item['id']}", headers=h).json()
    assert detail["config"] == {"turn_seconds": 5}
    assert all(set(x) == {"seat", "count", "reason"} for x in detail["history"])
    me = c.get("/api/me", headers=h).json()
    assert me["stats_by_game"]["govno"]["games_played"] == 1
    assert me["stats_by_game"]["shanta"]["games_played"] == 0
