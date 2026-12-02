FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY . .
ENV PATH="/app/.venv/bin:$PATH" PYTHONUNBUFFERED=1
# Trusted reverse proxies for X-Forwarded-For (client IP feeds the login/registration rate limits).
# NEVER use '*': any client could then spoof its IP. uvicorn reads FORWARDED_ALLOW_IPS itself.
# Set it on the deploy platform to the address/CIDR its edge proxy connects from, e.g.
#   Railway: the private-network range the platform proxy uses (check Railway docs / request.client in logs)
#   Fly.io:  the fly-proxy source range (Fly also sends Fly-Client-IP)
# Default "127.0.0.1,::1" = trust nobody external (client IP = direct peer).
ENV FORWARDED_ALLOW_IPS="127.0.0.1,::1"
# In-memory rooms: run exactly ONE instance/worker.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
