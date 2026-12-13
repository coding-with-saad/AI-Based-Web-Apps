"""Managed PyMongo client lifecycle.

The client is created lazily on first use. Importing the app or starting the
server never requires MongoDB to be configured or reachable.
"""

from __future__ import annotations

import logging
import re
from typing import Optional

from pymongo import MongoClient
from pymongo.database import Database

from app.core.config import get_settings

logger = logging.getLogger(__name__)

# Names that must never be targeted while the process is in test mode, even if
# they happen to end in `_test` (for example `fixquest_prod_test`).
_UNSAFE_NAME_SEGMENTS = frozenset({"prod", "production", "prd", "live"})

_client: Optional[MongoClient] = None


def is_configured() -> bool:
    """Return True when a MongoDB URI is configured."""
    return bool(get_settings().mongodb_uri)


def get_client() -> MongoClient:
    """Return the shared MongoClient, creating it on first use."""
    global _client
    settings = get_settings()
    if not settings.mongodb_uri:
        raise RuntimeError("MONGODB_URI is not configured")
    if _client is None:
        _client = MongoClient(
            settings.mongodb_uri,
            serverSelectionTimeoutMS=settings.mongodb_server_selection_timeout_ms,
            connectTimeoutMS=settings.mongodb_connect_timeout_ms,
            socketTimeoutMS=settings.mongodb_socket_timeout_ms,
            maxPoolSize=settings.mongodb_max_pool_size,
            minPoolSize=settings.mongodb_min_pool_size,
            retryWrites=True,
            tz_aware=True,
            appname=settings.app_name,
        )
    return _client


def get_database() -> Database:
    """Return the configured database handle.

    The test-mode safety guard runs before the client is created so a
    production-looking database name fails fast without opening a connection.
    """
    database_name = get_settings().database_name
    assert_safe_database_for_environment(database_name)
    return get_client()[database_name]


def ping() -> bool:
    """Ping the database. Returns True on success; raises on failure."""
    if not is_configured():
        return False
    get_client().admin.command("ping")
    return True


def close_client() -> None:
    """Close and reset the shared client (shutdown/tests)."""
    global _client
    if _client is not None:
        _client.close()
        _client = None


def assert_safe_database_for_environment(db_name: str) -> None:
    """Refuse to initialize a non-test database while running in test mode.

    This guards against accidentally pointing the test suite at a production
    database: in `ENVIRONMENT=test`, the database name must end with `_test`.
    """
    settings = get_settings()
    if settings.environment.strip().lower() != "test":
        return

    normalized = db_name.strip().lower()
    segments = {segment for segment in re.split(r"[^a-z0-9]+", normalized) if segment}
    unsafe_segment = segments & _UNSAFE_NAME_SEGMENTS
    if unsafe_segment or not normalized.endswith("_test"):
        raise RuntimeError(
            "Refusing to run against a production-looking database while "
            f"ENVIRONMENT=test (database={db_name!r}). Test databases must end "
            "with '_test' and must not use prod/production/prd/live names."
        )
