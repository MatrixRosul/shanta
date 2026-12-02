import pytest
from fastapi.testclient import TestClient

import app.rooms as rooms


@pytest.fixture(autouse=True)
def fast(monkeypatch):
    monkeypatch.setattr(rooms, "TRICK_PAUSE", 0.001)
    monkeypatch.setattr(rooms, "DEAL_PAUSE", 0.001)
    monkeypatch.setattr(rooms, "BOT_DELAY", (0.001, 0.002))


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
