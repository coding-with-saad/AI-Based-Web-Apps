"""Readiness endpoint tests (mocked DB; no real connection)."""

from fastapi.testclient import TestClient

from app.db import client as db_client
from app.main import app

client = TestClient(app)


def test_readiness_not_configured_returns_503() -> None:
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "not_configured"}


def test_readiness_ok_when_configured_and_ping_succeeds(monkeypatch) -> None:
    monkeypatch.setattr(db_client, "is_configured", lambda: True)
    monkeypatch.setattr(db_client, "ping", lambda: True)

    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "ok"}


def test_readiness_unavailable_when_ping_fails(monkeypatch) -> None:
    monkeypatch.setattr(db_client, "is_configured", lambda: True)

    def _boom() -> bool:
        raise RuntimeError("db down")

    monkeypatch.setattr(db_client, "ping", _boom)

    response = client.get("/api/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded", "database": "unavailable"}
