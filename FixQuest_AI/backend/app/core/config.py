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

    # Authentication backend: legacy JWT, dual (JWT + Firebase), or Firebase.
    auth_mode: str = "legacy"
    firebase_project_id: str = ""
    firebase_credentials_json: str = ""
    firebase_credentials_path: str = ""
    google_application_credentials: str = ""
    firebase_auth_emulator_host: str = ""
    firebase_check_revoked: bool = False
    firebase_enable_legacy_linking: bool = True

    # Data backend: `mongodb` keeps the Phase 1 bridge during the phased
    # cutover; `firestore` uses the native Firebase Firestore repositories.
    data_backend: str = "mongodb"
    firestore_database: str = "(default)"
    firestore_emulator_host: str = ""
    firestore_conversation_limit: int = 10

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

    # Abuse protection (per process; see docs/security-audit.md for the
    # multi-instance limitation). Windows are sliding and per client address.
    rate_limit_enabled: bool = True
    rate_limit_window_seconds: int = 60
    rate_limit_requests: int = 120
    rate_limit_auth_requests: int = 10
    rate_limit_ai_requests: int = 30
    # Only enable behind a trusted reverse proxy that overwrites X-Forwarded-For.
    trust_proxy_headers: bool = False
    security_headers_enabled: bool = True

    @property
    def cors_origins(self) -> list[str]:
        """Return configured CORS origins, split on commas."""
        return [origin.strip() for origin in self.frontend_url.split(",") if origin.strip()]

    @property
    def firebase_configured(self) -> bool:
        """Whether enough Firebase settings exist to attempt initialization."""
        return bool(
            self.firebase_project_id.strip()
            and (
                self.firebase_credentials_json.strip()
                or self.firebase_credentials_path.strip()
                or self.google_application_credentials.strip()
                or self.firebase_auth_emulator_host.strip()
                or self.firestore_emulator_host.strip()
            )
        )

    @property
    def firestore_enabled(self) -> bool:
        return self.data_backend.strip().lower() == "firestore"

    @property
    def firestore_configured(self) -> bool:
        return bool(self.firestore_enabled and self.firebase_configured)


_VALID_AUTH_MODES = frozenset({"legacy", "dual", "firebase"})
_VALID_DATA_BACKENDS = frozenset({"mongodb", "firestore"})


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
    mode = settings.auth_mode.strip().lower()
    if mode not in _VALID_AUTH_MODES:
        raise RuntimeError(
            "AUTH_MODE must be one of: legacy, dual, firebase."
        )

    backend = settings.data_backend.strip().lower()
    if backend not in _VALID_DATA_BACKENDS:
        raise RuntimeError("DATA_BACKEND must be one of: mongodb, firestore.")

    environment = settings.environment.strip().lower()
    if environment not in {"production", "prod"}:
        return

    if backend == "firestore":
        if not settings.firebase_project_id.strip():
            raise RuntimeError(
                "FIREBASE_PROJECT_ID is required when DATA_BACKEND is firestore."
            )
        if not settings.firebase_configured:
            raise RuntimeError(
                "Firebase credentials are required when DATA_BACKEND is firestore."
            )
        if settings.firestore_emulator_host.strip():
            raise RuntimeError(
                "FIRESTORE_EMULATOR_HOST must not be set in production."
            )

    if mode in {"dual", "firebase"}:
        if not settings.firebase_project_id.strip():
            raise RuntimeError(
                "FIREBASE_PROJECT_ID is required when AUTH_MODE is dual or firebase."
            )
        if not settings.firebase_configured:
            raise RuntimeError(
                "Firebase credentials are required when AUTH_MODE is dual or firebase."
            )
        if settings.firebase_auth_emulator_host.strip():
            raise RuntimeError(
                "FIREBASE_AUTH_EMULATOR_HOST must not be set in production."
            )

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
