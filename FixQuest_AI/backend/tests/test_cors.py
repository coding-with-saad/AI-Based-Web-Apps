"""CORS behavior for the configured frontend origin (no live server needed)."""

import mongomock
import pytest
from fastapi.testclient import TestClient

from app.core.deps import get_db
from app.main import app

ALLOWED_ORIGIN = "http://localhost:5173"
DISALLOWED_ORIGIN = "https://attacker.example"


@pytest.fixture()
def client():
    """Client backed by an in-memory DB so DB-backed routes are testable."""
    database = mongomock.MongoClient()["fixquest_ai_test"]
    app.dependency_overrides[get_db] = lambda: database
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()


def test_preflight_allows_configured_origin_and_headers(client: TestClient) -> None:
    response = client.options(
        "/api/v1/auth/login",
        headers={
            "Origin": ALLOWED_ORIGIN,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type, authorization",
        },
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN
    assert "POST" in response.headers["access-control-allow-methods"]
    allowed_headers = response.headers["access-control-allow-headers"].lower()
    assert "authorization" in allowed_headers
    assert "content-type" in allowed_headers
    # Bearer tokens are used, so cookies/credentials are not enabled.
    assert "access-control-allow-credentials" not in response.headers


def test_actual_request_includes_allow_origin(client: TestClient) -> None:
    response = client.get("/api/v1/health", headers={"Origin": ALLOWED_ORIGIN})
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_error_response_keeps_cors_header(client: TestClient) -> None:
    response = client.get("/api/v1/auth/me", headers={"Origin": ALLOWED_ORIGIN})
    assert response.status_code == 401
    assert response.headers["access-control-allow-origin"] == ALLOWED_ORIGIN


def test_unconfigured_origin_is_not_allowed(client: TestClient) -> None:
    response = client.get("/api/v1/health", headers={"Origin": DISALLOWED_ORIGIN})
    assert response.status_code == 200
    assert "access-control-allow-origin" not in response.headers
