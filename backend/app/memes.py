"""Private meme reactions: images of friends live in the DB (never in git) and are
served only to logged-in users. Uploaded with an admin token (scripts/upload_memes.py).
"""

from __future__ import annotations

import base64
import hmac
import os
import re
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import LargeBinary, String, select
from sqlalchemy.orm import Mapped, mapped_column

from app.auth import CurrentUser, Session
from app.db import Base, sessionmaker

router = APIRouter(prefix="/api")
MEME_ID_RE = re.compile(r"^[a-z0-9_]{2,24}$")
MAX_BYTES = 400_000

# ids currently available; reactions use "meme:<id>"
meme_ids: set[str] = set()


class Meme(Base):
    __tablename__ = "memes"
    id: Mapped[str] = mapped_column(String(24), primary_key=True)
    caption: Mapped[str] = mapped_column(String(60))
    position: Mapped[int] = mapped_column(default=0)
    image: Mapped[bytes] = mapped_column(LargeBinary)


class MemeIn(BaseModel):
    caption: str
    position: int = 0
    image_b64: str  # webp


async def load_meme_ids() -> None:
    async with sessionmaker()() as session:
        meme_ids.clear()
        meme_ids.update((await session.execute(select(Meme.id))).scalars())


def is_valid_reaction_meme(sticker: str) -> bool:
    return sticker.startswith("meme:") and sticker[5:] in meme_ids


@router.get("/memes")
async def list_memes(_: CurrentUser, session: Session) -> list[dict]:
    rows = (await session.execute(select(Meme.id, Meme.caption).order_by(Meme.position, Meme.id))).all()
    return [{"id": r.id, "caption": r.caption, "url": f"/api/memes/{r.id}.webp"} for r in rows]


@router.get("/memes/{meme_id}.webp")
async def meme_image(meme_id: str, _: CurrentUser, session: Session) -> Response:
    meme = await session.get(Meme, meme_id)
    if meme is None:
        raise HTTPException(404, "Мем не знайдено")
    return Response(meme.image, media_type="image/webp", headers={"Cache-Control": "private, max-age=86400"})


ADMIN_PREFIX = "/api/admin"
NOT_FOUND = {"detail": "Not Found"}  # byte-identical to Starlette's unknown-route reply


def is_admin_token(token: str | None) -> bool:
    expected = os.getenv("ADMIN_TOKEN")
    return bool(expected and token and hmac.compare_digest(token.encode(), expected.encode()))


async def admin_guard(request: Request, call_next):
    """HTTP middleware: without a valid admin token every /api/admin/* request (any method)
    looks exactly like an unknown route — checked before routing/body parsing, so no 405/422 leaks."""
    path = request.url.path
    if (path == ADMIN_PREFIX or path.startswith(ADMIN_PREFIX + "/")) and not is_admin_token(
        request.headers.get("x-admin-token")
    ):
        return JSONResponse(NOT_FOUND, status_code=404)
    return await call_next(request)


def _require_admin(x_admin_token: Annotated[str | None, Header()] = None) -> None:
    if not is_admin_token(x_admin_token):  # defence in depth; admin_guard already filtered
        raise HTTPException(404, "Not Found")


admin = APIRouter(prefix=ADMIN_PREFIX, include_in_schema=False, dependencies=[Depends(_require_admin)])


@admin.put("/memes/{meme_id}")
async def put_meme(meme_id: str, body: MemeIn, session: Session) -> dict:
    if not MEME_ID_RE.fullmatch(meme_id):
        raise HTTPException(400, "Bad meme id")
    image = base64.b64decode(body.image_b64)
    if len(image) > MAX_BYTES or image[8:12] != b"WEBP":
        raise HTTPException(400, "Image must be WEBP up to 400 KB")
    caption = " ".join(body.caption.split())[:60]
    meme = await session.get(Meme, meme_id)
    if meme is None:
        session.add(Meme(id=meme_id, caption=caption, position=body.position, image=image))
    else:
        meme.caption, meme.position, meme.image = caption, body.position, image
    await session.commit()
    meme_ids.add(meme_id)
    return {"ok": True, "id": meme_id}


@admin.delete("/memes/{meme_id}")
async def delete_meme(meme_id: str, session: Session) -> dict:
    meme = await session.get(Meme, meme_id)
    if meme is not None:
        await session.delete(meme)
        await session.commit()
    meme_ids.discard(meme_id)
    return {"ok": True}
