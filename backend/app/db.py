"""Database: SQLAlchemy 2 async models + session factory.

DATABASE_URL: SQLite locally (default), PostgreSQL in prod (Supabase/Neon/Railway).
`postgres://` / `postgresql://` URLs are normalised to the asyncpg driver.
"""

from __future__ import annotations

import os
import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, Connection, DateTime, ForeignKey, Integer, String, inspect, select, text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


def utcnow() -> datetime:
    return datetime.now(UTC)


def iso(dt: datetime) -> str:
    if dt.tzinfo is None:  # SQLite drops tz info; we always store UTC
        dt = dt.replace(tzinfo=UTC)
    return dt.astimezone(UTC).isoformat().replace("+00:00", "Z")


def new_id() -> str:
    return uuid.uuid4().hex


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    username: Mapped[str] = mapped_column(String(20))
    username_lower: Mapped[str] = mapped_column(String(20), unique=True, index=True)
    display_name: Mapped[str] = mapped_column(String(24))
    password_hash: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    def public(self) -> dict:
        return {
            "id": self.id,
            "username": self.username,
            "display_name": self.display_name,
            "created_at": iso(self.created_at),
        }


class AuthSession(Base):
    __tablename__ = "auth_sessions"
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    user: Mapped[User] = relationship(lazy="joined")


class Game(Base):
    __tablename__ = "games"
    id: Mapped[str] = mapped_column(String(32), primary_key=True, default=new_id)
    code: Mapped[str] = mapped_column(String(8))
    # games.registry id; rows from before the platform (v3) are migrated to "shanta"
    game_type: Mapped[str] = mapped_column(String(32), default="shanta", server_default="shanta", index=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    finished_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, index=True)
    players_count: Mapped[int] = mapped_column(Integer)
    deals_total: Mapped[int] = mapped_column(Integer)
    modes: Mapped[list] = mapped_column(JSON)
    config: Mapped[dict] = mapped_column(JSON)
    schedule: Mapped[list] = mapped_column(JSON)
    history: Mapped[list] = mapped_column(JSON)
    players: Mapped[list[GamePlayer]] = relationship(
        back_populates="game", lazy="selectin", order_by="GamePlayer.place", cascade="all, delete-orphan"
    )


class GamePlayer(Base):
    __tablename__ = "game_players"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    game_id: Mapped[str] = mapped_column(ForeignKey("games.id", ondelete="CASCADE"), index=True)
    seat: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(24))
    user_id: Mapped[str | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"), index=True, nullable=True)
    is_bot: Mapped[bool] = mapped_column(Boolean, default=False)
    score: Mapped[int] = mapped_column(Integer)
    place: Mapped[int] = mapped_column(Integer)
    game: Mapped[Game] = relationship(back_populates="players")


# ------------------------------------------------------------------ engine

_engine: AsyncEngine | None = None
_sessionmaker: async_sessionmaker[AsyncSession] | None = None


def database_url() -> str:
    return _normalize_url(os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./shanta.db"))[0]


def _normalize_url(url: str) -> tuple[str, dict]:
    """Turn a platform Postgres URL (Heroku/Neon/Supabase) into an asyncpg URL + connect_args.

    asyncpg does not understand libpq query params like ``sslmode``/``channel_binding``,
    so they are stripped and translated into ``connect_args``.
    """
    from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

    for prefix in ("postgres://", "postgresql://"):
        if url.startswith(prefix):
            url = "postgresql+asyncpg://" + url[len(prefix):]
    if not url.startswith("postgresql+asyncpg://"):
        return url, {}
    parts = urlsplit(url)
    params = dict(parse_qsl(parts.query))
    sslmode = params.pop("sslmode", None)
    params.pop("channel_binding", None)
    host = parts.hostname or ""
    local = host in ("localhost", "127.0.0.1", "::1", "") or host.endswith(".local")
    connect_args: dict = {}
    if sslmode != "disable" and not local:
        import ssl

        ctx = ssl.create_default_context()
        if sslmode not in ("verify-ca", "verify-full"):
            # Heroku Postgres uses certificates that don't verify against public CAs.
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        connect_args["ssl"] = ctx
    if parts.port == 6543 or "pooler" in host or params.pop("pgbouncer", None):
        connect_args["statement_cache_size"] = 0  # transaction poolers break prepared statements
    return urlunsplit(parts._replace(query=urlencode(params))), connect_args


async def init_db(url: str | None = None) -> None:
    global _engine, _sessionmaker
    final, connect_args = _normalize_url(url or os.getenv("DATABASE_URL", "sqlite+aiosqlite:///./shanta.db"))
    _engine = create_async_engine(final, pool_pre_ping=True, connect_args=connect_args)
    _sessionmaker = async_sessionmaker(_engine, expire_on_commit=False)
    async with _engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_migrate)


def _migrate(conn: Connection) -> None:
    """Idempotent column additions that `create_all` can't do on existing tables (SQLite + PostgreSQL)."""
    cols = {c["name"] for c in inspect(conn).get_columns("games")}
    if "game_type" not in cols:
        conn.execute(text("ALTER TABLE games ADD COLUMN game_type VARCHAR(32) NOT NULL DEFAULT 'shanta'"))
        conn.execute(text("CREATE INDEX IF NOT EXISTS ix_games_game_type ON games (game_type)"))


async def close_db() -> None:
    if _engine is not None:
        await _engine.dispose()


def sessionmaker() -> async_sessionmaker[AsyncSession]:
    assert _sessionmaker is not None, "init_db() was not called"
    return _sessionmaker


async def get_session() -> AsyncIterator[AsyncSession]:
    async with sessionmaker()() as session:
        yield session


__all__ = ["AuthSession", "Game", "GamePlayer", "User", "get_session", "init_db", "iso", "select", "sessionmaker"]
