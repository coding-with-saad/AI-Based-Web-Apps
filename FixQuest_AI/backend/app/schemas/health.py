"""Health endpoint schemas."""

from pydantic import BaseModel

from app.schemas.common import UTCDateTime


class HealthResponse(BaseModel):
    status: str
    version: str
    time: UTCDateTime


class ReadinessResponse(BaseModel):
    status: str
    database: str
