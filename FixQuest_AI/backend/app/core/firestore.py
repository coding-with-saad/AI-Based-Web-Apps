"""Firestore client provider built on the Phase 1 Firebase Admin app.

Initialization is lazy and reuses the same Admin SDK app/credentials as Firebase
Authentication. The Admin SDK bypasses Firestore Security Rules, so every
authorization decision must still happen in FastAPI.
"""

from __future__ import annotations

import logging
import os
from functools import lru_cache

from app.core.config import Settings, get_settings
from app.core.firebase import FirebaseConfigError, get_firebase_auth_service
from app.db.firestore_backend import (
    FirestoreConfigError,
    GoogleFirestoreBackend,
)

logger = logging.getLogger(__name__)


class FirestoreService:
    """Lazy Firestore client/backend wrapper."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._client = None
        self._backend: GoogleFirestoreBackend | None = None

    @property
    def is_configured(self) -> bool:
        return self._settings.firebase_configured

    @property
    def client(self):  # noqa: ANN201 - google client type is optional at import
        if self._client is None:
            self._client = self._initialize()
        return self._client

    @property
    def backend(self) -> GoogleFirestoreBackend:
        if self._backend is None:
            self._backend = GoogleFirestoreBackend(self.client)
        return self._backend

    def ping(self, *, timeout: float = 5.0) -> None:
        """Verify Firestore connectivity with a single lightweight read.

        Reads a harmless probe document and discards the result. The Admin SDK
        bypasses Security Rules, so this also exercises credentials. Any
        failure propagates as a safe domain error for readiness reporting.
        """
        try:
            self.client.collection("_readiness").document("probe").get(
                timeout=timeout
            )
        except FirebaseConfigError:
            raise
        except Exception as exc:  # noqa: BLE001 - convert to safe domain error
            raise FirestoreConfigError(
                "Firestore connectivity check failed."
            ) from exc

    def _initialize(self):  # noqa: ANN202
        if not self._settings.firebase_project_id.strip():
            raise FirebaseConfigError(
                "FIREBASE_PROJECT_ID is required when DATA_BACKEND=firestore."
            )

        emulator = self._settings.firestore_emulator_host.strip()
        if emulator:
            os.environ["FIRESTORE_EMULATOR_HOST"] = emulator

        # Reuse the authenticated Admin app so credentials exist exactly once.
        app = get_firebase_auth_service().app

        from firebase_admin import firestore

        database = self._settings.firestore_database.strip() or "(default)"
        try:
            client = firestore.client(app=app, database_id=database)
        except Exception as exc:  # noqa: BLE001 - convert to a safe domain error
            raise FirebaseConfigError(
                "Firestore client could not be initialized."
            ) from exc
        logger.info("Firestore client initialized for database %s", database)
        return client


@lru_cache
def get_firestore_service() -> FirestoreService:
    return FirestoreService(get_settings())


def reset_firestore_service() -> None:
    """Clear the cached wrapper (tests/process restart)."""
    get_firestore_service.cache_clear()


def close_firestore() -> None:
    """Drop client references; the underlying gRPC channel is managed by the SDK."""
    service = get_firestore_service()
    service._client = None  # noqa: SLF001 - deliberate lifecycle access
    service._backend = None  # noqa: SLF001
    reset_firestore_service()
