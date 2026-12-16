"""Firebase configuration and Admin SDK initialization tests (no network)."""

from __future__ import annotations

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
