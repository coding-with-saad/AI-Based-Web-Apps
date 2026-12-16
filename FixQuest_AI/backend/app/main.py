"""FastAPI application entry point."""

import logging
from contextlib import asynccontextmanager
from typing import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.core.config import assert_secure_production_settings, get_settings
from app.core.firebase import (
    close_firebase,
    initialize_firebase_if_configured,
)
from app.core.firestore import close_firestore
from app.core.handlers import register_exception_handlers
from app.core.logging import configure_logging
from app.core.middleware import RequestContextMiddleware
from app.db import client as db_client
from app.db.indexes import ensure_indexes
from app.routes import (
    admin,
    appliances,
    auth,
    conversations,
    diagnoses,
    health,
    maintenance,
    technicians,
    warranties,
)

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    """Manage the database lifecycle without failing startup when absent."""
    settings = get_settings()
    use_firestore = settings.firestore_enabled
    use_firebase = (
        settings.auth_mode.strip().lower() != "legacy" or use_firestore
    )

    if use_firestore:
        logger.info("DATA_BACKEND=firestore; MongoDB startup checks skipped")
    elif settings.mongodb_uri:
        try:
            db_client.get_client().admin.command("ping")
            summary = ensure_indexes(db_client.get_database())
            logger.info("MongoDB connected; indexes ensured: %s", summary)
        except Exception:  # noqa: BLE001 - readiness reports degraded instead
            logger.exception("MongoDB startup check failed; readiness will report degraded")
    else:
        logger.info("MONGODB_URI not configured; database features disabled")

    if use_firebase:
        initialized = initialize_firebase_if_configured()
        if not initialized:
            logger.warning(
                "Firebase is enabled but not ready; readiness will report degraded"
            )

    try:
        yield
    finally:
        if not use_firestore:
            db_client.close_client()
        if use_firebase:
            close_firestore()
            close_firebase()


def create_app() -> FastAPI:
    """Create and configure the FastAPI application."""
    settings = get_settings()
    assert_secure_production_settings(settings)
    configure_logging(settings.log_level)

    app = FastAPI(title=settings.app_name, version=__version__, lifespan=lifespan)

    # Added first => inner. CORS is added last => outermost so error responses
    # still carry CORS headers.
    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    register_exception_handlers(app)

    # Canonical versioned API prefix.
    app.include_router(health.router, prefix=settings.api_v1_prefix)
    app.include_router(auth.router, prefix=settings.api_v1_prefix)
    app.include_router(appliances.router, prefix=settings.api_v1_prefix)
    app.include_router(diagnoses.router, prefix=settings.api_v1_prefix)
    app.include_router(conversations.router, prefix=settings.api_v1_prefix)
    app.include_router(maintenance.router, prefix=settings.api_v1_prefix)
    app.include_router(warranties.router, prefix=settings.api_v1_prefix)
    app.include_router(technicians.public_router, prefix=settings.api_v1_prefix)
    app.include_router(technicians.admin_router, prefix=settings.api_v1_prefix)
    app.include_router(admin.router, prefix=settings.api_v1_prefix)
    # Compatibility alias matching the Phase 02 contract (`/api/...`).
    app.include_router(health.router, prefix="/api")
    app.include_router(auth.router, prefix="/api")
    app.include_router(appliances.router, prefix="/api")
    app.include_router(diagnoses.router, prefix="/api")
    app.include_router(conversations.router, prefix="/api")
    app.include_router(maintenance.router, prefix="/api")
    app.include_router(warranties.router, prefix="/api")
    app.include_router(technicians.public_router, prefix="/api")
    app.include_router(technicians.admin_router, prefix="/api")
    app.include_router(admin.router, prefix="/api")

    return app


app = create_app()
