"""Health and readiness routes."""

import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from app.core.config import get_settings
from app.db import client as db_client
from app.schemas.health import HealthResponse
from app.services.health_service import get_health

logger = logging.getLogger(__name__)

router = APIRouter(tags=["health"])


@router.get("/health", response_model=HealthResponse)
def health() -> HealthResponse:
    """Return basic API liveness information."""
    return get_health()


@router.get("/health/ready")
def readiness() -> JSONResponse:
    """Report database readiness without failing startup when DB is absent."""
    settings = get_settings()
    auth_mode = settings.auth_mode.strip().lower()

    if settings.firestore_enabled:
        if not settings.firebase_configured:
            return JSONResponse(
                status_code=503,
                content={
                    "status": "degraded",
                    "database": "not_configured",
                    "auth": "not_configured",
                },
            )
        try:
            from app.core.firestore import get_firestore_service

            # A constructed client alone does not prove connectivity; perform
            # one lightweight read so readiness reflects a reachable backend.
            get_firestore_service().ping()
        except Exception:  # noqa: BLE001 - readiness must never leak internals
            logger.warning("Firestore readiness check failed", exc_info=True)
            return JSONResponse(
                status_code=503,
                content={
                    "status": "degraded",
                    "database": "unavailable",
                    "auth": "ok",
                },
            )
        return JSONResponse(
            status_code=200,
            content={"status": "ok", "database": "firestore", "auth": "ok"},
        )

    auth_extra = (
        {}
        if auth_mode == "legacy"
        else {"auth": "ok" if settings.firebase_configured else "not_configured"}
    )

    if not db_client.is_configured():
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "not_configured", **auth_extra},
        )
    try:
        db_client.ping()
    except Exception:  # noqa: BLE001 - readiness must never leak internals
        logger.warning("Readiness ping failed", exc_info=True)
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "unavailable", **auth_extra},
        )
    return JSONResponse(
        status_code=200,
        content={"status": "ok", "database": "ok", **auth_extra},
    )
