"""In-process sliding-window rate limiting for sensitive endpoints.

This is deliberately dependency-free and per-process. It protects a single
Render instance from brute-force login attempts and runaway AI calls; a
multi-instance deployment needs a shared store (for example Redis) for a truly
global limit. That limitation is documented in ``docs/security-audit.md``.

Client identity is the socket peer by default. Behind a trusted reverse proxy,
set ``TRUST_PROXY_HEADERS=true`` so the first ``X-Forwarded-For`` hop is used.
Never enable that when clients can reach the process directly, or the header
could be spoofed.
"""

from __future__ import annotations

import math
import threading
import time
from collections import deque
from dataclasses import dataclass

from fastapi import FastAPI
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response

from app.core.errors import ErrorCode, error_payload

# Path suffixes (both /api/v1 and the /api compatibility alias end the same way).
_AUTH_PATHS = ("/auth/login", "/auth/register")
_AI_PATHS = ("/diagnoses",)
_AI_SUFFIXES = ("/exchange",)


@dataclass(frozen=True)
class LimitRule:
    name: str
    limit: int
    window_seconds: int


def classify_request(method: str, path: str) -> str:
    """Return the rule name for a request: ``auth``, ``ai``, or ``default``."""
    if method == "POST" and path.endswith(_AUTH_PATHS):
        return "auth"
    if method == "PATCH" and path.endswith("/auth/me"):
        return "auth"
    if method == "POST" and (
        path.endswith(_AI_PATHS) or path.endswith(_AI_SUFFIXES)
    ):
        return "ai"
    return "default"


class SlidingWindowLimiter:
    """Thread-safe sliding-window counter keyed by client + rule."""

    def __init__(self) -> None:
        self._events: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def check(
        self, key: str, limit: int, window_seconds: int, *, now: float | None = None
    ) -> tuple[bool, int]:
        """Record an attempt and return ``(allowed, retry_after_seconds)``."""
        if limit <= 0:
            return True, 0
        current = time.monotonic() if now is None else now
        cutoff = current - window_seconds
        with self._lock:
            events = self._events.setdefault(key, deque())
            while events and events[0] <= cutoff:
                events.popleft()
            if len(events) >= limit:
                retry_after = max(1, math.ceil(events[0] + window_seconds - current))
                return False, retry_after
            events.append(current)
            # Bound memory if many distinct clients appear.
            if len(self._events) > 10_000:
                for stale_key in [
                    name for name, queue in self._events.items() if not queue
                ]:
                    self._events.pop(stale_key, None)
            return True, 0

    def reset(self) -> None:
        with self._lock:
            self._events.clear()


def _client_key(request: Request, *, trust_forwarded_for: bool) -> str:
    if trust_forwarded_for:
        forwarded = request.headers.get("X-Forwarded-For", "")
        if forwarded:
            return forwarded.split(",")[0].strip() or "unknown"
    client = request.client
    return client.host if client else "unknown"


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Apply per-client limits to auth, AI, and general API traffic."""

    def __init__(
        self,
        app: FastAPI,
        *,
        enabled: bool = True,
        window_seconds: int = 60,
        default_limit: int = 120,
        auth_limit: int = 10,
        ai_limit: int = 30,
        trust_forwarded_for: bool = False,
        limiter: SlidingWindowLimiter | None = None,
    ) -> None:
        super().__init__(app)
        self.enabled = enabled
        self.rules = {
            "default": LimitRule("default", default_limit, window_seconds),
            "auth": LimitRule("auth", auth_limit, window_seconds),
            "ai": LimitRule("ai", ai_limit, window_seconds),
        }
        self.trust_forwarded_for = trust_forwarded_for
        self.limiter = limiter or SlidingWindowLimiter()

    async def dispatch(
        self, request: Request, call_next: RequestResponseEndpoint
    ) -> Response:
        if not self.enabled:
            return await call_next(request)

        rule = self.rules[classify_request(request.method, request.url.path)]
        client = _client_key(
            request, trust_forwarded_for=self.trust_forwarded_for
        )
        allowed, retry_after = self.limiter.check(
            f"{rule.name}:{client}", rule.limit, rule.window_seconds
        )
        if not allowed:
            request_id = getattr(request.state, "request_id", None)
            return JSONResponse(
                status_code=429,
                content=error_payload(
                    ErrorCode.RATE_LIMITED,
                    "Too many requests. Please wait and try again.",
                    request_id=request_id,
                ),
                headers={"Retry-After": str(retry_after)},
            )
        return await call_next(request)
