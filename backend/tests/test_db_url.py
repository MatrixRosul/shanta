from app.db import _normalize_url


def test_heroku_url():
    url, args = _normalize_url("postgres://u:p@ec2-1-2-3-4.compute-1.amazonaws.com:5432/db")
    assert url == "postgresql+asyncpg://u:p@ec2-1-2-3-4.compute-1.amazonaws.com:5432/db"
    assert "ssl" in args and "statement_cache_size" not in args


def test_neon_params_stripped():
    url, args = _normalize_url("postgresql://u:p@ep-x.eu.aws.neon.tech/db?sslmode=require&channel_binding=require")
    assert "sslmode" not in url and "channel_binding" not in url and "ssl" in args


def test_supabase_pooler():
    _, args = _normalize_url("postgresql://u:p@aws-0-eu.pooler.supabase.com:6543/postgres")
    assert args["statement_cache_size"] == 0


def test_sqlite_and_local_untouched():
    assert _normalize_url("sqlite+aiosqlite:///./x.db") == ("sqlite+aiosqlite:///./x.db", {})
    assert _normalize_url("postgresql://u:p@localhost/db")[1] == {}


def test_client_ip_trusted_hops(monkeypatch):
    from types import SimpleNamespace
    from app.auth import client_ip

    req = SimpleNamespace(headers={"x-forwarded-for": "6.6.6.6, 1.2.3.4"}, client=SimpleNamespace(host="10.0.0.1"))
    assert client_ip(req) == "10.0.0.1"
    monkeypatch.setenv("TRUSTED_PROXY_HOPS", "1")
    assert client_ip(req) == "1.2.3.4"
