"""Username + password auth with opaque bearer session tokens (stored hashed)."""

from __future__ import annotations

import os

import asyncio
import hashlib
import re
import secrets
import time
import unicodedata
from decimal import ROUND_HALF_UP, Decimal
from collections import defaultdict, deque
from datetime import UTC, timedelta
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AuthSession, Game, GamePlayer, User, get_session, utcnow
from games.registry import DEFAULT_GAME, GAMES

router = APIRouter(prefix="/api")
_hasher = PasswordHasher()

USERNAME_RE = re.compile(r"^[\w.\-]{3,20}$")
LOGIN_WINDOW = 300  # seconds
LOGIN_MAX_FAILURES = 8  # per username (any IP) — the primary lock
LOGIN_MAX_FAILURES_IP = 30  # per client IP (any username) — secondary, catches spraying
LOGIN_MAX_USERNAME = 64  # longer login attempts are rejected before any work
REGISTER_WINDOW = 3600
REGISTER_MAX_PER_IP = 10
SESSION_TTL = timedelta(days=180)  # tokens older than this are invalid (by AuthSession.created_at)
_PRUNE_EVERY = 60  # seconds
_failures: dict[str, deque[float]] = defaultdict(deque)  # "u:<login>" / "ip:<addr>" -> failure times
_registrations: dict[str, deque[float]] = defaultdict(deque)  # ip -> registration times
_last_prune = 0.0

Session = Annotated[AsyncSession, Depends(get_session)]


class Credentials(BaseModel):
    username: str
    password: str


class ProfilePatch(BaseModel):
    display_name: str


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def normalize_login(username: str) -> str:
    """Canonical form used for lookup *and* rate-limit keys: strip + NFKC + lower."""
    return unicodedata.normalize("NFKC", username.strip()).lower()


def _script(ch: str) -> str | None:
    name = unicodedata.name(ch, "")
    for script in ("LATIN", "CYRILLIC"):
        if name.startswith(script):
            return script
    return None


def validate_username(username: str) -> str:
    """For NEW registrations only (existing accounts keep logging in as before)."""
    username = unicodedata.normalize("NFKC", username.strip())
    if not USERNAME_RE.fullmatch(username):
        raise HTTPException(400, "Логін: 3–20 символів — літери, цифри, _ . -")
    if not any(c.isalnum() for c in username):
        raise HTTPException(400, "Логін має містити хоча б одну літеру або цифру")
    if {"LATIN", "CYRILLIC"} <= {_script(c) for c in username if c.isalpha()}:
        raise HTTPException(400, "Логін: не змішуй латиницю й кирилицю в одному імені")
    return username


def validate_password(password: str) -> str:
    if not 6 <= len(password) <= 128:
        raise HTTPException(400, "Пароль: від 6 до 128 символів")
    return password


_ZWJ = "\u200d"  # zero-width joiner: needed inside emoji sequences


def validate_display_name(name: str) -> str:
    name = " ".join(name.split())
    if not 1 <= len(name) <= 24:
        raise HTTPException(400, "Ім'я: від 1 до 24 символів")
    marks = 0
    for ch in name:
        cat = unicodedata.category(ch)
        if cat in ("Cc", "Cs", "Co", "Cn") or (cat == "Cf" and ch != _ZWJ):
            raise HTTPException(400, "Ім'я містить недозволені символи")
        marks = marks + 1 if cat.startswith("M") else 0
        if marks > 2:
            raise HTTPException(400, "Ім'я містить забагато діакритичних знаків")
    return name


async def _issue_token(session: AsyncSession, user: User) -> str:
    token = secrets.token_urlsafe(32)
    session.add(AuthSession(token_hash=_hash_token(token), user_id=user.id))
    await session.commit()
    return token


def client_ip(request: Request) -> str:
    # With uvicorn --proxy-headers this is X-Forwarded-For, but ONLY from proxies listed in
    # FORWARDED_ALLOW_IPS (see Dockerfile); otherwise the direct peer address.
    # Platforms whose router APPENDS the real client IP to X-Forwarded-For (Heroku: 1 hop)
    # set TRUSTED_PROXY_HOPS; we then take that entry counted from the right, which a client
    # cannot forge (anything it sends ends up further left).
    hops = int(os.getenv("TRUSTED_PROXY_HOPS", "0") or 0)
    if hops > 0:
        chain = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",") if p.strip()]
        if len(chain) >= hops:
            return chain[-hops]
    return request.client.host if request.client else "?"


def _recent(store: dict[str, deque[float]], key: str, window: float, now: float) -> int:
    q = store.get(key)
    if q is None:
        return 0
    while q and now - q[0] > window:
        q.popleft()
    if not q:
        del store[key]
        return 0
    return len(q)


def _prune(now: float) -> None:
    """Drop expired entries so the limiter dicts can't grow without bound."""
    global _last_prune
    if now - _last_prune < _PRUNE_EVERY:
        return
    _last_prune = now
    for key in list(_failures):
        _recent(_failures, key, LOGIN_WINDOW, now)
    for key in list(_registrations):
        _recent(_registrations, key, REGISTER_WINDOW, now)


def _check_login_rate(user_key: str, ip_key: str, now: float) -> None:
    if (
        _recent(_failures, user_key, LOGIN_WINDOW, now) >= LOGIN_MAX_FAILURES
        or _recent(_failures, ip_key, LOGIN_WINDOW, now) >= LOGIN_MAX_FAILURES_IP
    ):
        raise HTTPException(429, "Забагато спроб входу. Спробуй за кілька хвилин")


def reset_limits() -> None:
    """For tests."""
    global _last_prune
    _failures.clear()
    _registrations.clear()
    _last_prune = 0.0


async def current_user(session: Session, authorization: Annotated[str | None, Header()] = None) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Потрібно увійти")
    token = authorization[7:].strip()
    row = await session.get(AuthSession, _hash_token(token))
    if row is None:
        raise HTTPException(401, "Сесія недійсна, увійди знову")
    created = row.created_at if row.created_at.tzinfo else row.created_at.replace(tzinfo=UTC)  # SQLite drops tz
    if utcnow() - created > SESSION_TTL:
        await session.delete(row)
        await session.commit()
        raise HTTPException(401, "Сесія застаріла, увійди знову")
    return row.user


CurrentUser = Annotated[User, Depends(current_user)]


@router.post("/auth/register")
async def register(body: Credentials, request: Request, session: Session) -> dict:
    now = time.time()
    _prune(now)
    ip = client_ip(request)
    if _recent(_registrations, ip, REGISTER_WINDOW, now) >= REGISTER_MAX_PER_IP:
        raise HTTPException(429, "Забагато реєстрацій з цієї адреси. Спробуй пізніше")
    username = validate_username(body.username)
    password = validate_password(body.password)
    pw_hash = await asyncio.to_thread(_hasher.hash, password)
    user = User(username=username, username_lower=username.lower(), display_name=username, password_hash=pw_hash)
    session.add(user)
    try:
        await session.flush()
    except IntegrityError as e:
        await session.rollback()
        raise HTTPException(409, "Такий логін уже зайнятий") from e
    token = await _issue_token(session, user)
    _registrations[ip].append(time.time())
    return {"auth_token": token, "user": user.public()}


@router.post("/auth/login")
async def login(body: Credentials, request: Request, session: Session) -> dict:
    if len(body.username) > LOGIN_MAX_USERNAME or len(body.password) > 128:
        raise HTTPException(401, "Невірний логін або пароль")  # no hashing / DB work for junk
    now = time.time()
    _prune(now)
    login_key = normalize_login(body.username)
    user_key, ip_key = f"u:{login_key}", f"ip:{client_ip(request)}"
    _check_login_rate(user_key, ip_key, now)
    # Accounts created before NFKC normalisation are stored as plain strip().lower().
    candidates = {login_key, body.username.strip().lower()}
    user = (
        await session.execute(select(User).where(User.username_lower.in_(candidates)).limit(1))
    ).scalars().first()
    ok = False
    if user is not None:
        try:
            ok = await asyncio.to_thread(_hasher.verify, user.password_hash, body.password)
        except (VerifyMismatchError, InvalidHashError):
            ok = False
    if not ok:
        t = time.time()
        _failures[user_key].append(t)
        _failures[ip_key].append(t)
        raise HTTPException(401, "Невірний логін або пароль")
    _failures.pop(user_key, None)
    token = await _issue_token(session, user)
    return {"auth_token": token, "user": user.public()}


@router.post("/auth/logout")
async def logout(session: Session, authorization: Annotated[str | None, Header()] = None) -> dict:
    if authorization and authorization.lower().startswith("bearer "):
        row = await session.get(AuthSession, _hash_token(authorization[7:].strip()))
        if row is not None:
            await session.delete(row)
            await session.commit()
    return {"ok": True}


def _half_up(value, quantum: str) -> Decimal:
    return Decimal(str(value)).quantize(Decimal(quantum), ROUND_HALF_UP)


def _stat_columns():
    gp = GamePlayer
    return (
        func.count(gp.id),
        func.coalesce(func.sum(case((gp.place == 1, 1), else_=0)), 0),
        func.max(gp.score),
        func.avg(gp.score),
        func.avg(gp.place),
    )


def _stats(count, wins, best, avg_score, avg_place) -> dict:
    return {
        "games_played": int(count),
        "wins": int(wins),
        "best_score": best,
        # half-up (3.25 -> 3.3, 2.5 -> 3), not Python's banker's rounding
        "avg_score": int(_half_up(avg_score, "1")) if avg_score is not None else None,
        "avg_place": float(_half_up(avg_place, "0.1")) if avg_place is not None else None,
    }


async def user_stats(session: AsyncSession, user_id: str) -> dict:
    """All games together."""
    row = (await session.execute(select(*_stat_columns()).where(GamePlayer.user_id == user_id))).one()
    return _stats(*row)


async def user_stats_by_game(session: AsyncSession, user_id: str) -> dict[str, dict]:
    """Every registered game (zeros when never played) + any other game found in the user's history."""
    rows = (
        await session.execute(
            select(Game.game_type, *_stat_columns())
            .join(Game, Game.id == GamePlayer.game_id)
            .where(GamePlayer.user_id == user_id)
            .group_by(Game.game_type)
        )
    ).all()
    out = {gid: _stats(0, 0, None, None, None) for gid in GAMES}
    for game_type, *cols in rows:
        out[game_type or DEFAULT_GAME] = _stats(*cols)
    return out


@router.get("/me")
async def me(user: CurrentUser, session: Session) -> dict:
    return {
        "user": user.public(),
        "stats": await user_stats(session, user.id),
        "stats_by_game": await user_stats_by_game(session, user.id),
    }


@router.patch("/me")
async def patch_me(body: ProfilePatch, user: CurrentUser, session: Session) -> dict:
    user = await session.merge(user)
    user.display_name = validate_display_name(body.display_name)
    await session.commit()
    return {"user": user.public()}
