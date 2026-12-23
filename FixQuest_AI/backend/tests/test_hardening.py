"""Security middleware tests: rate limiting, headers, and request classes."""

from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.core.rate_limit import (
    RateLimitMiddleware,
    SlidingWindowLimiter,
    classify_request,
)
from app.core.security_headers import SecurityHeadersMiddleware


def _rate_limited_app(**overrides) -> FastAPI:
    app = FastAPI()
    options = {
        "enabled": True,
        "window_seconds": 60,
        "default_limit": 100,
        "auth_limit": 2,
        "ai_limit": 3,
        **overrides,
    }
    app.add_middleware(RateLimitMiddleware, **options)

    @app.post("/auth/login")
    def login() -> dict[str, bool]:
        return {"ok": True}

    @app.post("/api/v1/diagnoses")
    def diagnose() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/api/v1/health")
    def health() -> dict[str, bool]:
        return {"ok": True}

    return app


def test_request_classification() -> None:
    assert classify_request("POST", "/api/v1/auth/login") == "auth"
    assert classify_request("POST", "/api/auth/register") == "auth"
    assert classify_request("PATCH", "/api/v1/auth/me") == "auth"
    assert classify_request("POST", "/api/v1/diagnoses") == "ai"
    assert classify_request("POST", "/api/v1/conversations/x/exchange") == "ai"
    assert classify_request("GET", "/api/v1/appliances") == "default"


def test_auth_endpoint_returns_429_with_retry_after() -> None:
    with TestClient(_rate_limited_app()) as client:
        assert client.post("/auth/login").status_code == 200
        assert client.post("/auth/login").status_code == 200
        blocked = client.post("/auth/login")

    assert blocked.status_code == 429
    assert blocked.json()["error"]["code"] == "RATE_LIMITED"
    assert int(blocked.headers["Retry-After"]) >= 1


def test_ai_and_default_rules_are_independent() -> None:
    with TestClient(_rate_limited_app()) as client:
        for _ in range(3):
            assert client.post("/api/v1/diagnoses").status_code == 200
        assert client.post("/api/v1/diagnoses").status_code == 429
        # A different rule (and path) is unaffected.
        assert client.get("/api/v1/health").status_code == 200


def test_rate_limiting_can_be_disabled() -> None:
    with TestClient(_rate_limited_app(enabled=False, auth_limit=1)) as client:
        for _ in range(5):
            assert client.post("/auth/login").status_code == 200


def test_sliding_window_expires_old_events() -> None:
    limiter = SlidingWindowLimiter()
    assert limiter.check("k", 2, 60, now=100.0) == (True, 0)
    assert limiter.check("k", 2, 60, now=101.0) == (True, 0)
    allowed, retry_after = limiter.check("k", 2, 60, now=102.0)
    assert allowed is False
    assert retry_after == 58
    # Once the first attempt leaves the window, capacity returns.
    assert limiter.check("k", 2, 60, now=161.0) == (True, 0)


def test_security_headers_are_present() -> None:
    app = FastAPI()
    app.add_middleware(SecurityHeadersMiddleware, hsts=False)

    @app.get("/ping")
    def ping() -> dict[str, bool]:
        return {"ok": True}

    with TestClient(app) as client:
        response = client.get("/ping")

    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert response.headers["Referrer-Policy"] == "no-referrer"
    assert response.headers["Cache-Control"] == "no-store"
    assert "Strict-Transport-Security" not in response.headers


def test_hsts_only_on_https() -> None:
    app = FastAPI()
    app.add_middleware(SecurityHeadersMiddleware, hsts=True)

    @app.get("/ping")
    def ping() -> dict[str, bool]:
        return {"ok": True}

    with TestClient(app, base_url="https://testserver") as client:
        assert "Strict-Transport-Security" in client.get("/ping").headers
    with TestClient(app) as client:
        assert "Strict-Transport-Security" not in client.get("/ping").headers


def test_main_app_sets_security_headers() -> None:
    from app.main import app

    with TestClient(app) as client:
        response = client.get("/api/v1/health")
    assert response.status_code == 200
    assert response.headers["X-Content-Type-Options"] == "nosniff"


@pytest.mark.parametrize("path", ["/api/v1/health", "/api/health"])
def test_health_alias_still_works(path: str) -> None:
    from app.main import app

    with TestClient(app) as client:
        assert client.get(path).status_code == 200
