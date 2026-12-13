"""Health endpoint tests."""

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_v1_returns_ok() -> None:
    response = client.get("/api/v1/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert "version" in body
    assert "time" in body


def test_health_alias_returns_ok() -> None:
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_uses_utc_z_timestamp() -> None:
    response = client.get("/api/v1/health")
    time_value = response.json()["time"]
    assert time_value.endswith("Z")


def test_health_sets_request_id_header() -> None:
    response = client.get("/api/v1/health")
    assert response.headers.get("X-Request-ID")
