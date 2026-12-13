"""Health check service."""

from datetime import datetime, timezone

from app import __version__
from app.schemas.health import HealthResponse


def get_health() -> HealthResponse:
    """Build a basic liveness payload."""
    return HealthResponse(
        status="ok",
        version=__version__,
        time=datetime.now(timezone.utc),
    )
