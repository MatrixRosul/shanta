"""Play one full match between scripted accounts on a running local server (dev only).

Usage: uv run --with websockets python scripts/simulate_game.py http://localhost:8010 accounts.json
accounts.json: [{"username": "...", "password": "...", "display_name": "..."}] (first one hosts)
"""

from __future__ import annotations

import asyncio
import json
import random
import sys
import urllib.error
import urllib.request

import websockets

CONFIG = {"modes": ["standard"], "max_deal_repeats": "per_player", "turn_seconds": 0}


def post(api: str, path: str, body: dict | None = None, token: str | None = None) -> dict:
    req = urllib.request.Request(api + path, data=json.dumps(body or {}).encode(), method="POST",
                                 headers={"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {})})
    with urllib.request.urlopen(req) as r:
        return json.loads(r.read())


def login(api: str, acc: dict) -> str:
    try:
        return post(api, "/api/auth/register", {"username": acc["username"], "password": acc["password"]})["auth_token"]
    except urllib.error.HTTPError:
        return post(api, "/api/auth/login", {"username": acc["username"], "password": acc["password"]})["auth_token"]


def choose_bid(g: dict, rng: random.Random) -> int:
    allowed = g["allowed_bids"]
    target = round(g["hand_size"] / len(g["seats"]) + rng.uniform(-0.7, 0.7))
    return min(allowed, key=lambda v: (abs(v - target), v))


async def player(api: str, code: str, sess: dict, host: bool, done: asyncio.Event, rng: random.Random) -> None:
    ws_url = api.replace("http", "ws", 1) + f"/ws/{code}?token={sess['token']}"
    async with websockets.connect(ws_url, max_size=None) as ws:
        if host:
            await ws.send(json.dumps({"type": "set_config", "config": CONFIG}))
            await asyncio.sleep(0.5)
            await ws.send(json.dumps({"type": "start"}))
        last = None
        while not done.is_set():
            msg = json.loads(await ws.recv())
            if msg["type"] != "state":
                continue
            st = msg["state"]
            g = st["game"]
            if st["status"] == "finished":
                done.set()
                if host:
                    print("finished:", {p["name"]: s["score"] for p, s in zip(st["players"], g["seats"])})
                return
            if not g:
                continue
            key = (g["deal_index"], g["phase"], sum(x.get("taken") or 0 for x in g["seats"]), len(g.get("trick") or []), g.get("turn"))
            if key == last:
                continue
            if g.get("allowed_bids"):
                last = key
                await asyncio.sleep(rng.uniform(0.05, 0.2))
                await ws.send(json.dumps({"type": "bid", "value": choose_bid(g, rng)}))
            elif g.get("legal_plays"):
                last = key
                await asyncio.sleep(rng.uniform(0.05, 0.2))
                await ws.send(json.dumps({"type": "play", **rng.choice(g["legal_plays"])}))
            if host and g["phase"] == "deal_complete" and key != last:
                last = key
                print(f"deal {g['deal_index'] + 1}/{g['deals_total']}", flush=True)


async def main(api: str, accounts_path: str) -> None:
    accs = json.load(open(accounts_path, encoding="utf-8"))
    tokens = [login(api, a) for a in accs]
    for a, t in zip(accs, tokens):
        if a.get("display_name"):
            req = urllib.request.Request(api + "/api/me", data=json.dumps({"display_name": a["display_name"]}).encode(), method="PATCH",
                                         headers={"Content-Type": "application/json", "Authorization": f"Bearer {t}"})
            urllib.request.urlopen(req).read()
    host = post(api, "/api/rooms", token=tokens[0])
    sessions = [host] + [post(api, f"/api/rooms/{host['code']}/join", token=t) for t in tokens[1:]]
    print("room", host["code"], flush=True)
    done = asyncio.Event()
    rng = random.Random()
    await asyncio.gather(*(player(api, host["code"], s, i == 0, done, rng) for i, s in enumerate(sessions)))


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2]))
