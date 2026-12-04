import pytest
from fastapi.testclient import TestClient

import app.auth as auth
import app.rooms as rooms
import games.govno.module as govno_module
import games.shanta.module as shanta_module


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(shanta_module, "TRICK_PAUSE", 0.001)
    monkeypatch.setattr(shanta_module, "DEAL_PAUSE", 0.001)
    monkeypatch.setattr(rooms, "BOT_DELAY", (0.001, 0.002))
    monkeypatch.setattr(govno_module, "COLLECT_PAUSE", 0.001)
    monkeypatch.setattr(govno_module, "BOT_SLAP_DELAY", (0.001, 0.003))
    monkeypatch.setattr(rooms, "PING_FIRST", 3600.0)  # no pings in tests unless a test asks for them
    auth.reset_limits()  # rate-limit state is process-global; every test starts clean


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{tmp_path}/test.db")
    from app.main import app

    with TestClient(app) as c:
        yield c


_counter = iter(range(10**6))


def register(client, username=None, password="secret123"):
    username = username or f"user{next(_counter)}"
    r = client.post("/api/auth/register", json={"username": username, "password": password})
    assert r.status_code == 200, r.text
    data = r.json()
    return {"Authorization": f"Bearer {data['auth_token']}"}, data["user"]
