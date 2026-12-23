"""Readiness endpoint tests (mocked DB; no real connection)."""

import pytest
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


def _firestore_settings():
    from app.core.config import Settings

    return Settings(
        data_backend="firestore",
        firebase_project_id="demo-project",
        firebase_credentials_json='{"project_id": "demo-project"}',
    )


def test_firestore_readiness_pings_connectivity(monkeypatch) -> None:
    calls: list[str] = []

    class FakeFirestoreService:
        def ping(self) -> None:
            calls.append("ping")

    monkeypatch.setattr(
        "app.routes.health.get_settings", lambda: _firestore_settings()
    )
    monkeypatch.setattr(
        "app.core.firestore.get_firestore_service", lambda: FakeFirestoreService()
    )

    response = client.get("/api/v1/health/ready")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "database": "firestore",
        "auth": "ok",
    }
    assert calls == ["ping"]


def test_firestore_readiness_unavailable_when_ping_fails(monkeypatch) -> None:
    class FailingFirestoreService:
        def ping(self) -> None:
            raise RuntimeError("internal credentials detail should not leak")

    monkeypatch.setattr(
        "app.routes.health.get_settings", lambda: _firestore_settings()
    )
    monkeypatch.setattr(
        "app.core.firestore.get_firestore_service",
        lambda: FailingFirestoreService(),
    )

    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "database": "unavailable",
        "auth": "ok",
    }
    assert "internal credentials detail" not in response.text


def test_firestore_readiness_not_configured_returns_503(monkeypatch) -> None:
    from app.core.config import Settings

    monkeypatch.setattr(
        "app.routes.health.get_settings", lambda: Settings(data_backend="firestore")
    )
    response = client.get("/api/v1/health/ready")
    assert response.status_code == 503
    assert response.json() == {
        "status": "degraded",
        "database": "not_configured",
        "auth": "not_configured",
    }


def test_firestore_ping_reads_probe_document_and_wraps_errors() -> None:
    from app.core.config import Settings
    from app.core.firestore import FirestoreService
    from app.db.firestore_backend import FirestoreConfigError

    class Snapshot:
        exists = False

    class Doc:
        def get(self, timeout: float):
            assert timeout == 3.0
            return Snapshot()

    class Collection:
        def document(self, doc_id: str):
            assert doc_id == "probe"
            return Doc()

    class Client:
        def collection(self, name: str):
            assert name == "_readiness"
            return Collection()

    service = FirestoreService(Settings())
    service._client = Client()  # noqa: SLF001 - test-only injection
    service.ping(timeout=3.0)

    class FailingDoc:
        def get(self, timeout: float):
            raise RuntimeError("network down")

    class FailingCollection:
        def document(self, doc_id: str):
            return FailingDoc()

    class FailingClient:
        def collection(self, name: str):
            return FailingCollection()

    service._client = FailingClient()  # noqa: SLF001 - test-only injection
    with pytest.raises(FirestoreConfigError, match="connectivity"):
        service.ping(timeout=3.0)


def test_firestore_service_initializes_admin_client(monkeypatch) -> None:
    from types import SimpleNamespace

    import firebase_admin.firestore as admin_firestore

    from app.core.config import Settings
    from app.core.firestore import FirestoreService

    fake_app = object()
    fake_client = object()
    calls: list[tuple[object, str]] = []

    def fake_client_factory(*, app, database_id):
        calls.append((app, database_id))
        return fake_client

    monkeypatch.setattr(
        "app.core.firestore.get_firebase_auth_service",
        lambda: SimpleNamespace(app=fake_app),
    )
    monkeypatch.setattr(admin_firestore, "client", fake_client_factory)

    service = FirestoreService(
        Settings(
            firebase_project_id="demo-project",
            firestore_database="custom-db",
        )
    )
    assert service.client is fake_client
    assert calls == [(fake_app, "custom-db")]
