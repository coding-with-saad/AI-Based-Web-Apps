"""Safety checks: the test environment must be isolated from production."""

from types import SimpleNamespace

import pytest

from app.core.config import get_settings
from app.db import client as db_client


def test_tests_run_in_isolated_environment() -> None:
    settings = get_settings()
    assert settings.environment == "test"
    assert settings.mongodb_uri == ""
    assert settings.database_name == "fixquest_ai_test"
    assert settings.secret_key != "dev-only-change-me"
    assert "example.com" not in settings.secret_key


def test_production_looking_database_names_are_refused(monkeypatch) -> None:
    monkeypatch.setattr(
        db_client,
        "get_settings",
        lambda: SimpleNamespace(environment="test"),
    )

    for name in (
        "fixquest_ai",
        "production",
        "fixquest_prod",
        "fixquest_live",
        "fixquest_ai_prd_test",
        "fixquest_ai_prod_test",
    ):
        with pytest.raises(RuntimeError, match="production-looking"):
            db_client.assert_safe_database_for_environment(name)


def test_test_suffix_database_name_is_allowed(monkeypatch) -> None:
    monkeypatch.setattr(
        db_client,
        "get_settings",
        lambda: SimpleNamespace(environment="test"),
    )
    # Must not raise.
    db_client.assert_safe_database_for_environment("fixquest_ai_test")


def test_guard_is_skipped_outside_test_environment(monkeypatch) -> None:
    monkeypatch.setattr(
        db_client,
        "get_settings",
        lambda: SimpleNamespace(environment="development"),
    )
    # The guard only applies to test mode; production configuration is
    # validated by deployment/readiness checks instead.
    db_client.assert_safe_database_for_environment("fixquest_ai")


def test_get_database_refuses_unsafe_name_before_opening_client(monkeypatch) -> None:
    unsafe_settings = SimpleNamespace(
        environment="test",
        mongodb_uri="mongodb://127.0.0.1:27017",
        database_name="fixquest_ai_prod",
    )
    monkeypatch.setattr(db_client, "get_settings", lambda: unsafe_settings)

    def _must_not_connect():
        raise AssertionError("Mongo client must not be created for an unsafe database")

    monkeypatch.setattr(db_client, "get_client", _must_not_connect)

    with pytest.raises(RuntimeError, match="production-looking"):
        db_client.get_database()


def test_get_database_returns_configured_test_database(monkeypatch) -> None:
    settings = SimpleNamespace(
        environment="test",
        mongodb_uri="mongodb://127.0.0.1:27017",
        database_name="fixquest_ai_test",
    )
    monkeypatch.setattr(db_client, "get_settings", lambda: settings)

    class FakeClient:
        def __getitem__(self, name: str) -> str:
            assert name == "fixquest_ai_test"
            return f"database:{name}"

    monkeypatch.setattr(db_client, "get_client", lambda: FakeClient())

    assert db_client.get_database() == "database:fixquest_ai_test"
