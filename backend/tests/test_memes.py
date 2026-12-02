"""Private meme reactions (docs/protocol.md, «Меми»)."""

import base64

import pytest

from tests.conftest import register

WEBP = b"RIFF\x1a\x00\x00\x00WEBPVP8L\x0d\x00\x00\x00/\x00\x00\x00\x10\x07\x10\x11\x11\x88\x88\xfe\x07\x00"


@pytest.fixture
def admin(monkeypatch):
    monkeypatch.setenv("ADMIN_TOKEN", "test-admin")
    return {"X-Admin-Token": "test-admin"}


def test_upload_list_and_fetch_requires_auth(client, admin):
    c = client
    body = {"caption": "Ми точно в плюсі?", "position": 1, "image_b64": base64.b64encode(WEBP).decode()}
    assert c.put("/api/admin/memes/vplusi", json=body).status_code == 404  # no token -> hidden
    assert c.put("/api/admin/memes/vplusi", json=body, headers={"X-Admin-Token": "nope"}).status_code == 404
    assert c.put("/api/admin/memes/vplusi", json=body, headers=admin).json() == {"ok": True, "id": "vplusi"}
    bad = {**body, "image_b64": base64.b64encode(b"not an image").decode()}
    assert c.put("/api/admin/memes/x1", json=bad, headers=admin).status_code == 400

    assert c.get("/api/memes").status_code == 401
    assert c.get("/api/memes/vplusi.webp").status_code == 401
    h, _ = register(c)
    assert c.get("/api/memes", headers=h).json() == [
        {"id": "vplusi", "caption": "Ми точно в плюсі?", "url": "/api/memes/vplusi.webp"}
    ]
    r = c.get("/api/memes/vplusi.webp", headers=h)
    assert r.status_code == 200 and r.headers["content-type"] == "image/webp" and r.content == WEBP


def test_meme_reaction_whitelist(client, admin):
    c = client
    body = {"caption": "Єбаааать", "image_b64": base64.b64encode(WEBP).decode()}
    c.put("/api/admin/memes/yebat", json=body, headers=admin)
    h, _ = register(c)
    s = c.post("/api/rooms", headers=h).json()
    with c.websocket_connect(f"/ws/{s['code']}?token={s['token']}") as ws:
        ws.receive_json()
        ws.send_json({"type": "react", "sticker": "meme:nope"})
        assert ws.receive_json()["type"] == "error"
        ws.send_json({"type": "react", "sticker": "meme:yebat"})
        assert ws.receive_json() == {"type": "reaction", "player_id": s["player_id"], "sticker": "meme:yebat"}

    c.delete("/api/admin/memes/yebat", headers=admin)
    assert c.get("/api/memes", headers=h).json() == []
