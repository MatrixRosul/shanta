"""Username + password auth with opaque bearer session tokens (stored hashed)."""

from __future__ import annotations

import asyncio
import hashlib
import re
import secrets
import time
from collections import defaultdict, deque
from typing import Annotated

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import case, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AuthSession, GamePlayer, User, get_session

router = APIRouter(prefix="/api")
_hasher = PasswordHasher()

USERNAME_RE = re.compile(r"^[\w.\-]{3,20}$")
LOGIN_WINDOW = 300  # seconds
LOGIN_MAX_FAILURES = 8
_failures: dict[str, deque[float]] = defaultdict(deque)

Session = Annotated[AsyncSession, Depends(get_session)]


class Credentials(BaseModel):
    username: str
    password: str


class ProfilePatch(BaseModel):
    display_name: str


def _hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def validate_username(username: str) -> str:
    username = username.strip()
    if not USERNAME_RE.fullmatch(username):
        raise HTTPException(400, "Логін: 3–20 символів — літери, цифри, _ . -")
    return username


def validate_password(password: str) -> str:
    if not 6 <= len(password) <= 128:
        raise HTTPException(400, "Пароль: від 6 до 128 символів")
    return password


def validate_display_name(name: str) -> str:
    name = " ".join(name.split())
    if not 1 <= len(name) <= 24:
        raise HTTPException(400, "Ім'я: від 1 до 24 символів")
    return name


async def _issue_token(session: AsyncSession, user: User) -> str:
    token = secrets.token_urlsafe(32)
    session.add(AuthSession(token_hash=_hash_token(token), user_id=user.id))
    await session.commit()
    return token


def _rate_key(request: Request, username: str) -> str:
    ip = request.client.host if request.client else "?"
    return f"{ip}|{username.lower()}"


def _check_rate(key: str) -> None:
    q = _failures[key]
    now = time.time()
    while q and now - q[0] > LOGIN_WINDOW:
        q.popleft()
    if len(q) >= LOGIN_MAX_FAILURES:
        raise HTTPException(429, "Забагато спроб входу. Спробуй за кілька хвилин")


async def current_user(session: Session, authorization: Annotated[str | None, Header()] = None) -> User:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(401, "Потрібно увійти")
    token = authorization[7:].strip()
    row = await session.get(AuthSession, _hash_token(token))
    if row is None:
        raise HTTPException(401, "Сесія недійсна, увійди знову")
    return row.user


CurrentUser = Annotated[User, Depends(current_user)]


@router.post("/auth/register")
async def register(body: Credentials, session: Session) -> dict:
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
    return {"auth_token": token, "user": user.public()}


@router.post("/auth/login")
async def login(body: Credentials, request: Request, session: Session) -> dict:
    key = _rate_key(request, body.username)
    _check_rate(key)
    user = (
        await session.execute(select(User).where(User.username_lower == body.username.strip().lower()))
    ).scalar_one_or_none()
    ok = False
    if user is not None:
        try:
            ok = await asyncio.to_thread(_hasher.verify, user.password_hash, body.password)
        except (VerifyMismatchError, InvalidHashError):
            ok = False
    if not ok:
        _failures[key].append(time.time())
        raise HTTPException(401, "Невірний логін або пароль")
    _failures.pop(key, None)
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


async def user_stats(session: AsyncSession, user_id: str) -> dict:
    gp = GamePlayer
    count, wins, best, avg_score, avg_place = (
        await session.execute(
            select(
                func.count(gp.id),
                func.coalesce(func.sum(case((gp.place == 1, 1), else_=0)), 0),
                func.max(gp.score),
                func.avg(gp.score),
                func.avg(gp.place),
            ).where(gp.user_id == user_id)
        )
    ).one()
    return {
        "games_played": int(count),
        "wins": int(wins),
        "best_score": best,
        "avg_score": round(float(avg_score)) if avg_score is not None else None,
        "avg_place": round(float(avg_place), 1) if avg_place is not None else None,
    }


@router.get("/me")
async def me(user: CurrentUser, session: Session) -> dict:
    return {"user": user.public(), "stats": await user_stats(session, user.id)}


@router.patch("/me")
async def patch_me(body: ProfilePatch, user: CurrentUser, session: Session) -> dict:
    user = await session.merge(user)
    user.display_name = validate_display_name(body.display_name)
    await session.commit()
    return {"user": user.public()}
