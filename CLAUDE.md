# Shanta — платформа карткових ігор з друзями

Онлайн-платформа для кастомних карткових ігор компанії друзів. Перша гра — **Шанта**; згодом додаються інші (кожна — окремий модуль у `backend/games/<name>/`).

## Стек
- Frontend: React + TypeScript + Vite, Tailwind v4, Framer Motion (`frontend/`). Mobile-first, PWA-ready. Мова UI — українська.
- Backend: Python, FastAPI + WebSocket, in-memory кімнати (`backend/`), керування залежностями — `uv`.
- БД: SQLAlchemy 2 async; локально SQLite, у проді PostgreSQL (`DATABASE_URL`). Акаунти — логін+пароль (argon2), bearer-токени сесій; завершені партії зберігаються в історію.
- Деплой (план): фронт — Vercel; бекенд — Railway/Fly (Vercel не тримає WebSocket); PostgreSQL — Supabase/Neon.

## Джерела правди
- Правила Шанти: `docs/rules/shanta.md`. Будь-яка зміна правил — спершу в документ, потім код + тест.
- Протокол клієнт↔сервер: `docs/protocol.md`. Змінюючи стан/повідомлення — оновлюй протокол і `frontend/src/protocol.ts` разом.

## Принципи
- Сервер авторитетний: уся валідація ходів і підрахунок — у рушії `backend/games/shanta/`, клієнт лише показує `legal_plays` / `allowed_bids`.
- Рушій — чистий синхронний Python без I/O; тести в `backend/tests/` (`uv run pytest`).
- Дизайн — рівня senior: плавні анімації (роздача, хід, взятка), адаптив під телефон.

## Запуск
- Backend: `cd backend && uv run uvicorn app.main:app --reload --port 8010` (порт 8000 зайнятий іншим проєктом)
- Frontend: `cd frontend && npm run dev`
