# Shanta backend

FastAPI + WebSocket сервер і чистий Python-рушій гри.

```bash
uv sync
uv run pytest                                   # тести правил, партії, сервера
uv run uvicorn app.main:app --reload --port 8010
```

- `engine/` — спільні примітиви (карти, колода) для всіх ігор платформи.
- `games/shanta/` — Шанта: `trick.py` (взятка, 7♠), `scoring.py`, `match.py` (партія), `bot.py`.
- `app/` — FastAPI: `main.py` (REST + WS), `rooms.py` (кімнати, таймери, боти).

Правила: `../docs/rules/shanta.md`. Протокол: `../docs/protocol.md`.
Env: `CORS_ORIGINS` (через кому, за замовч. `*`).
