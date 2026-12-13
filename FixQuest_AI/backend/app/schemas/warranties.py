"""Warranty request/response schemas.

Dates are calendar dates (stored as UTC midnight). Status is **derived** from
the dates on every read and is never accepted from the client.

Document handling is metadata-only: no file bytes, URLs, or storage paths are
accepted. Uploads are unavailable until secure object storage is configured.
"""

from datetime import date, datetime, timezone
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import UTCDateTime
from app.schemas.diagnoses import ApplianceSnapshot

MAX_DOCUMENT_BYTES = 100 * 1024 * 1024


class WarrantyStatus(str, Enum):
    ACTIVE = "active"
    EXPIRING_SOON = "expiring_soon"
    EXPIRED = "expired"
    NOT_STARTED = "not_started"


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _clean_appliance_id(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class DocumentMetadata(BaseModel):
    """Metadata describing a document; the file itself is not stored."""

    model_config = ConfigDict(extra="forbid")

    file_name: str = Field(min_length=1, max_length=255)
    content_type: str | None = Field(default=None, max_length=120)
    size_bytes: int | None = Field(default=None, ge=0, le=MAX_DOCUMENT_BYTES)

    @field_validator("file_name")
    @classmethod
    def validate_file_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("file_name cannot be blank.")
        return cleaned

    @field_validator("content_type")
    @classmethod
    def clean_content_type(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)


class WarrantyCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appliance_id: str | None = None
    provider_name: str = Field(min_length=1, max_length=120)
    policy_number: str | None = Field(default=None, max_length=120)
    coverage_summary: str | None = Field(default=None, max_length=2000)
    starts_on: date
    expires_on: date
    document: DocumentMetadata | None = None

    @field_validator("provider_name")
    @classmethod
    def validate_provider_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("provider_name cannot be blank.")
        return cleaned

    @field_validator("policy_number", "coverage_summary")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("appliance_id")
    @classmethod
    def clean_appliance_id(cls, value: str | None) -> str | None:
        return _clean_appliance_id(value)

    @model_validator(mode="after")
    def validate_date_range(self) -> "WarrantyCreate":
        if self.expires_on < self.starts_on:
            raise ValueError("expires_on must be on or after starts_on.")
        return self


class WarrantyUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appliance_id: str | None = None
    provider_name: str | None = Field(default=None, max_length=120)
    policy_number: str | None = Field(default=None, max_length=120)
    coverage_summary: str | None = Field(default=None, max_length=2000)
    starts_on: date | None = None
    expires_on: date | None = None
    document: DocumentMetadata | None = None

    @field_validator("provider_name")
    @classmethod
    def validate_provider_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("provider_name cannot be blank.")
        return cleaned

    @field_validator("policy_number", "coverage_summary")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("appliance_id")
    @classmethod
    def clean_appliance_id(cls, value: str | None) -> str | None:
        return _clean_appliance_id(value)

    @model_validator(mode="after")
    def validate_payload(self) -> "WarrantyUpdate":
        provided = self.model_fields_set
        if not provided:
            raise ValueError("Provide at least one field to update.")
        for field in ("provider_name", "starts_on", "expires_on"):
            if field in provided and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class WarrantyResponse(BaseModel):
    id: str
    appliance_id: str | None = None
    appliance_snapshot: ApplianceSnapshot | None = None
    provider_name: str
    policy_number: str | None = None
    coverage_summary: str | None = None
    starts_on: date
    expires_on: date
    status: WarrantyStatus
    days_until_expiry: int
    document: DocumentMetadata | None = None
    # Secure storage is not configured: metadata only, no uploads.
    document_upload_available: bool = False
    created_at: UTCDateTime
    updated_at: UTCDateTime


def today_utc() -> date:
    return datetime.now(timezone.utc).date()
