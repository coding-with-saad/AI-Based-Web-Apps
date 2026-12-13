"""Production configuration guards: weak secrets and wildcard CORS are refused."""

import pytest

from app.core.config import Settings, assert_secure_production_settings

_STRONG_SECRET = "a-strong-production-secret-value-0123456789"


def _settings(**overrides) -> Settings:
    values = {
        "environment": "production",
        "secret_key": _STRONG_SECRET,
        "frontend_url": "https://fixquest.example.com",
    }
    values.update(overrides)
    return Settings(**values)


def test_development_and_test_allow_convenience_defaults() -> None:
    assert_secure_production_settings(
        _settings(environment="development", secret_key="dev-only-change-me")
    )
    assert_secure_production_settings(
        _settings(environment="test", secret_key="dev-only-change-me")
    )


@pytest.mark.parametrize(
    "secret",
    [
        "",
        "dev-only-change-me",
        "replace_with_a_long_random_secret",
        "short-secret",
    ],
)
def test_production_refuses_weak_or_placeholder_secret(secret: str) -> None:
    with pytest.raises(RuntimeError, match="SECRET_KEY"):
        assert_secure_production_settings(_settings(secret_key=secret))


def test_production_refuses_wildcard_cors_origin() -> None:
    with pytest.raises(RuntimeError, match="Wildcard CORS"):
        assert_secure_production_settings(
            _settings(frontend_url="https://fixquest.example.com,*")
        )


def test_production_accepts_strong_secret_and_explicit_origin() -> None:
    assert_secure_production_settings(_settings())
