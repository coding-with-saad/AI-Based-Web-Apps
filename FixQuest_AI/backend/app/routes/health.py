"""Health and readiness routes."""

import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse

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
    if not db_client.is_configured():
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "not_configured"},
        )
    try:
        db_client.ping()
    except Exception:  # noqa: BLE001 - readiness must never leak internals
        logger.warning("Readiness ping failed", exc_info=True)
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "database": "unavailable"},
        )
    return JSONResponse(status_code=200, content={"status": "ok", "database": "ok"})
