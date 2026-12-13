"""Application settings loaded from environment variables (and optional .env)."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Runtime configuration.

    Values come from the process environment first, then an optional `.env`
    file in the backend working directory. Unknown keys are ignored so the
    same environment can be shared across phases.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "FixQuest AI"
    environment: str = "development"

    secret_key: str = "dev-only-change-me"
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    mongodb_uri: str = ""
    database_name: str = "fixquest_ai"
    mongodb_server_selection_timeout_ms: int = 5000
    mongodb_connect_timeout_ms: int = 5000
    mongodb_socket_timeout_ms: int = 10000
    mongodb_max_pool_size: int = 20
    mongodb_min_pool_size: int = 0

    ai_provider: str = ""
    ai_api_key: str = ""
    ai_model: str = ""
    ai_base_url: str = "https://api.openai.com/v1"
    ai_timeout_seconds: int = 20
    ai_max_retries: int = 2

    frontend_url: str = "http://localhost:5173"
    log_level: str = "INFO"
    api_v1_prefix: str = "/api/v1"

    @property
    def cors_origins(self) -> list[str]:
        """Return configured CORS origins, split on commas."""
        return [origin.strip() for origin in self.frontend_url.split(",") if origin.strip()]


# Placeholder secrets that must never reach a production deployment.
_WEAK_SECRET_KEYS = frozenset(
    {
        "",
        "dev-only-change-me",
        "changeme",
        "change-me",
        "replace_with_a_long_random_secret",
        "replace_with_long_random_secret",
        "secret",
        "test",
    }
)
_MIN_PRODUCTION_SECRET_LENGTH = 32


def assert_secure_production_settings(settings: Settings) -> None:
    """Fail fast when production is configured with insecure defaults.

    Development and test environments may use convenience defaults; a real
    deployment must provide a strong JWT secret and must not allow a wildcard
    CORS origin, otherwise tokens could be forged or any site could call the API.
    """
    environment = settings.environment.strip().lower()
    if environment not in {"production", "prod"}:
        return

    secret = settings.secret_key.strip()
    if secret.lower() in _WEAK_SECRET_KEYS or len(secret) < _MIN_PRODUCTION_SECRET_LENGTH:
        raise RuntimeError(
            "SECRET_KEY must be a strong non-placeholder value of at least "
            f"{_MIN_PRODUCTION_SECRET_LENGTH} characters in production."
        )

    if any(origin == "*" for origin in settings.cors_origins):
        raise RuntimeError(
            "Wildcard CORS origins are not allowed in production; set FRONTEND_URL "
            "to the deployed frontend origin(s)."
        )


@lru_cache
def get_settings() -> Settings:
    """Return a cached Settings instance."""
    return Settings()
