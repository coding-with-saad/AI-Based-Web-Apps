"""Firebase configuration and Admin SDK initialization tests (no network)."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest
import firebase_admin

from app.core.config import Settings, assert_secure_production_settings
from app.core.firebase import (
    FirebaseAuthService,
    FirebaseConfigError,
    initialize_firebase_if_configured,
    reset_firebase_auth_service,
)
_STRONG_SECRET = "a-strong-production-secret-value-0123456789"


def _settings(**overrides) -> Settings:
    values = {
        "environment": "production",
        "secret_key": _STRONG_SECRET,
        "frontend_url": "https://fixquest.example.com",
    }
    values.update(overrides)
    return Settings(**values)


def test_firebase_configured_requires_project_and_credentials_or_emulator() -> None:
    assert not Settings(firebase_project_id="").firebase_configured
    assert not Settings(firebase_project_id="demo").firebase_configured
    assert Settings(
        firebase_project_id="demo", firebase_auth_emulator_host="127.0.0.1:9099"
    ).firebase_configured
    assert Settings(
        firebase_project_id="demo", firebase_credentials_json="{}"
    ).firebase_configured


@pytest.mark.parametrize("mode", ["legacy", "dual", "firebase"])
def test_valid_auth_modes_accepted_in_development(mode: str) -> None:
    assert_secure_production_settings(Settings(auth_mode=mode, environment="test"))


def test_invalid_auth_mode_rejected() -> None:
    with pytest.raises(RuntimeError, match="AUTH_MODE"):
        assert_secure_production_settings(Settings(auth_mode="mongo"))


def test_production_firebase_mode_requires_project_and_credentials() -> None:
    with pytest.raises(RuntimeError, match="FIREBASE_PROJECT_ID"):
        assert_secure_production_settings(_settings(auth_mode="dual"))
    with pytest.raises(RuntimeError, match="credentials"):
        assert_secure_production_settings(
            _settings(auth_mode="firebase", firebase_project_id="demo")
        )


def test_production_rejects_auth_emulator() -> None:
    with pytest.raises(RuntimeError, match="EMULATOR"):
        assert_secure_production_settings(
            _settings(
                auth_mode="dual",
                firebase_project_id="demo",
                firebase_auth_emulator_host="127.0.0.1:9099",
            )
        )


def test_invalid_service_account_json_is_a_config_error() -> None:
    service = FirebaseAuthService(
        Settings(
            firebase_project_id="demo",
            firebase_credentials_json="{not-json",
        )
    )
    with pytest.raises(FirebaseConfigError, match="not valid JSON"):
        _ = service.app


def test_missing_project_id_is_a_config_error() -> None:
    service = FirebaseAuthService(
        Settings(firebase_credentials_json='{"project_id": "demo"}')
    )
    with pytest.raises(FirebaseConfigError, match="FIREBASE_PROJECT_ID"):
        _ = service.app


def test_legacy_mode_never_initializes_firebase(monkeypatch) -> None:
    reset_firebase_auth_service()
    monkeypatch.setenv("AUTH_MODE", "legacy")
    assert initialize_firebase_if_configured() is False
    reset_firebase_auth_service()


def test_emulator_initialization_uses_project_id(monkeypatch) -> None:
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
    service = FirebaseAuthService(
        Settings(
            firebase_project_id="demo-project",
            firebase_auth_emulator_host="127.0.0.1:9099",
        )
    )
    app = service.app
    try:
        assert app.project_id == "demo-project"
    finally:
        firebase_admin.delete_app(app)
        reset_firebase_auth_service()


def test_legacy_auth_with_firestore_backend_initializes_firebase(monkeypatch) -> None:
    calls: list[str] = []

    class FakeFirebaseService:
        @property
        def app(self) -> object:
            calls.append("app")
            return object()

    monkeypatch.setattr(
        "app.core.firebase.get_settings",
        lambda: Settings(
            auth_mode="legacy",
            data_backend="firestore",
            firebase_project_id="demo-project",
            firebase_credentials_json='{"project_id": "demo-project"}',
        ),
    )
    monkeypatch.setattr(
        "app.core.firebase.get_firebase_auth_service",
        lambda: FakeFirebaseService(),
    )

    assert initialize_firebase_if_configured() is True
    assert calls == ["app"]


def test_legacy_auth_with_firestore_backend_warns_when_unconfigured(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.core.firebase.get_settings",
        lambda: Settings(auth_mode="legacy", data_backend="firestore"),
    )
    assert initialize_firebase_if_configured() is False


def test_firestore_emulator_alone_does_not_initialize_auth_without_credentials(
    monkeypatch,
) -> None:
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "")
    service = FirebaseAuthService(
        Settings(
            firebase_project_id="demo-project",
            firestore_emulator_host="127.0.0.1:8080",
        )
    )
    with pytest.raises(FirebaseConfigError, match="credentials"):
        _ = service.app


def test_both_emulators_initialize_without_credentials(monkeypatch) -> None:
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099")
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "127.0.0.1:8080")
    service = FirebaseAuthService(
        Settings(
            firebase_project_id="demo-project",
            firebase_auth_emulator_host="127.0.0.1:9099",
            firestore_emulator_host="127.0.0.1:8080",
        )
    )
    app = service.app
    try:
        assert app.project_id == "demo-project"
    finally:
        firebase_admin.delete_app(app)
        reset_firebase_auth_service()


def test_firestore_emulator_with_real_auth_keeps_credentials(monkeypatch) -> None:
    monkeypatch.setenv("FIREBASE_AUTH_EMULATOR_HOST", "")
    monkeypatch.setenv("FIRESTORE_EMULATOR_HOST", "")
    captured: dict[str, object] = {}

    class StubApp:
        project_id = "demo-project"

    def fake_certificate(value: object) -> str:
        captured["service_account"] = value
        return "credential-handle"

    def fake_initialize_app(cred: object = None, options: object = None) -> StubApp:
        captured["cred"] = cred
        captured["options"] = options
        return StubApp()

    monkeypatch.setattr(
        "app.core.firebase.credentials.Certificate", fake_certificate
    )
    monkeypatch.setattr(
        "app.core.firebase.firebase_admin.initialize_app", fake_initialize_app
    )
    service = FirebaseAuthService(
        Settings(
            firebase_project_id="demo-project",
            firebase_credentials_json='{"project_id": "demo-project"}',
            firestore_emulator_host="127.0.0.1:8080",
        )
    )

    app = service.app
    assert app.project_id == "demo-project"
    assert captured["cred"] == "credential-handle"
    assert captured["options"] == {"projectId": "demo-project"}
    assert os.environ.get("FIRESTORE_EMULATOR_HOST") == "127.0.0.1:8080"
    assert not os.environ.get("FIREBASE_AUTH_EMULATOR_HOST")


def test_firestore_indexes_remove_rejected_appliance_group_and_need_no_notification_composites() -> None:
    indexes_path = Path(__file__).resolve().parents[2] / "firestore.indexes.json"
    data = json.loads(indexes_path.read_text(encoding="utf-8"))
    indexes = data["indexes"]

    assert not [
        index
        for index in indexes
        if index.get("collectionGroup") == "appliances"
        and index.get("queryScope") == "COLLECTION_GROUP"
    ]
    assert not [
        index
        for index in indexes
        if index.get("collectionGroup") == "appliances"
        and [field.get("fieldPath") for field in index.get("fields", [])]
        == ["status"]
    ]
    # Notifications are read from owner subcollections with single-field
    # filters/order (is_read, created_at, dedup_key), covered by Firestore's
    # automatic single-field indexes; no composite index is required.
    assert not [
        index
        for index in indexes
        if index.get("collectionGroup") == "notifications"
    ]
    for index in indexes:
        assert index["queryScope"] in {"COLLECTION", "COLLECTION_GROUP"}
        assert index["fields"]


def test_technician_indexes_match_order_fields() -> None:
    indexes_path = Path(__file__).resolve().parents[2] / "firestore.indexes.json"
    data = json.loads(indexes_path.read_text(encoding="utf-8"))
    technician_indexes = [
        index
        for index in data["indexes"]
        if index.get("collectionGroup") == "technicians"
        and index.get("queryScope") == "COLLECTION"
    ]
    assert len(technician_indexes) == 4
    shapes = set()
    for index in technician_indexes:
        fields = index["fields"]
        ordered_paths = [field["fieldPath"] for field in fields if "order" in field]
        assert ordered_paths[-2:] == ["name", "created_at"]
        assert fields[-1] == {
            "fieldPath": "created_at",
            "order": "ASCENDING",
        }
        shapes.add(
            tuple(
                (field["fieldPath"], field.get("order"), field.get("arrayConfig"))
                for field in fields
            )
        )
    assert shapes == {
        (("name", "ASCENDING", None), ("created_at", "ASCENDING", None)),
        (
            ("is_active", "ASCENDING", None),
            ("name", "ASCENDING", None),
            ("created_at", "ASCENDING", None),
        ),
        (
            ("service_categories", None, "CONTAINS"),
            ("name", "ASCENDING", None),
            ("created_at", "ASCENDING", None),
        ),
        (
            ("is_active", "ASCENDING", None),
            ("service_categories", None, "CONTAINS"),
            ("name", "ASCENDING", None),
            ("created_at", "ASCENDING", None),
        ),
    }
