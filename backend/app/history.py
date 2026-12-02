"""Finished-game persistence and the profile game-history endpoints."""

from __future__ import annotations

import logging

from fastapi import APIRouter, HTTPException, Query
from sqlalchemy import func, select

from app.auth import CurrentUser, Session
from app.db import Game, GamePlayer, iso, sessionmaker, utcnow

log = logging.getLogger("shanta.history")
router = APIRouter(prefix="/api")


def places(scores: list[int]) -> list[int]:
    """Competition ranking: 100, 100, 80 -> 1, 1, 3."""
    return [1 + sum(1 for o in scores if o > s) for s in scores]


def snapshot(room) -> dict:
    """Copy everything needed from a finished room (call under the room lock)."""
    m = room.match
    ranks = places(m.scores)
    return {
        "code": room.code,
        "started_at": room.started_at or utcnow(),
        "players_count": m.n,
        "deals_total": len(m.schedule),
        "modes": [mode.value for mode in m.config.modes],
        "config": m.config.to_dict(),
        "schedule": [{"mode": d.mode.value, "hand_size": d.hand_size} for d in m.schedule],
        "history": m.history,
        "players": [
            {
                "seat": p.seat,
                "name": p.name,
                "user_id": p.user_id,
                "is_bot": p.is_bot,
                "score": m.scores[p.seat],
                "place": ranks[p.seat],
            }
            for p in room.players
        ],
    }


async def save_game(data: dict) -> str | None:
    if not any(p["user_id"] for p in data["players"]):
        return None  # nobody to show it to
    async with sessionmaker()() as session:
        game = Game(**{k: v for k, v in data.items() if k != "players"})
        game.players = [GamePlayer(**p) for p in data["players"]]
        session.add(game)
        await session.commit()
        return game.id


def _summary(game: Game, user_id: str) -> dict:
    me = next(p for p in game.players if p.user_id == user_id)
    return {
        "id": game.id,
        "code": game.code,
        "started_at": iso(game.started_at),
        "finished_at": iso(game.finished_at),
        "players_count": game.players_count,
        "deals_total": game.deals_total,
        "modes": game.modes,
        "my_seat": me.seat,
        "my_score": me.score,
        "my_place": me.place,
        "players": [
            {
                "seat": p.seat,
                "name": p.name,
                "user_id": p.user_id,
                "is_bot": p.is_bot,
                "score": p.score,
                "place": p.place,
                "is_me": p.user_id == user_id,
            }
            for p in sorted(game.players, key=lambda p: (p.place, p.seat))
        ],
    }


@router.get("/me/games")
async def my_games(
    user: CurrentUser,
    session: Session,
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict:
    mine = select(GamePlayer.game_id).where(GamePlayer.user_id == user.id)
    total = (await session.execute(select(func.count()).select_from(mine.subquery()))).scalar_one()
    games = (
        await session.execute(
            select(Game).where(Game.id.in_(mine)).order_by(Game.finished_at.desc()).limit(limit).offset(offset)
        )
    ).scalars().all()
    return {"items": [_summary(g, user.id) for g in games], "total": total}


@router.get("/games/{game_id}")
async def game_detail(game_id: str, user: CurrentUser, session: Session) -> dict:
    game = await session.get(Game, game_id)
    if game is None:
        raise HTTPException(404, "Гру не знайдено")
    if not any(p.user_id == user.id for p in game.players):
        raise HTTPException(403, "Ти не грав у цій партії")
    return {**_summary(game, user.id), "config": game.config, "schedule": game.schedule, "history": game.history}


__all__ = ["router", "save_game", "snapshot"]
