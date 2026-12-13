"""Appliance request/response schemas and enums."""

from datetime import date, datetime, timezone
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.common import UTCDateTime


class ApplianceCategory(str, Enum):
    AIR_CONDITIONER = "air_conditioner"
    REFRIGERATOR = "refrigerator"
    WASHING_MACHINE = "washing_machine"
    ELECTRONICS = "electronics"
    OTHER = "other"


class ApplianceStatus(str, Enum):
    ACTIVE = "active"
    RETIRED = "retired"


def _validate_purchase_date(value: date | None) -> date | None:
    if value is None:
        return None
    if value > datetime.now(timezone.utc).date():
        raise ValueError("purchase_date cannot be in the future.")
    return value


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class ApplianceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    category: ApplianceCategory
    brand: str | None = Field(default=None, max_length=80)
    model: str | None = Field(default=None, max_length=80)
    serial_number: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=80)
    purchase_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank.")
        return cleaned

    @field_validator("brand", "model", "serial_number", "location", "notes")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("purchase_date")
    @classmethod
    def validate_date(cls, value: date | None) -> date | None:
        return _validate_purchase_date(value)


class ApplianceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=120)
    category: ApplianceCategory | None = None
    brand: str | None = Field(default=None, max_length=80)
    model: str | None = Field(default=None, max_length=80)
    serial_number: str | None = Field(default=None, max_length=120)
    location: str | None = Field(default=None, max_length=80)
    purchase_date: date | None = None
    notes: str | None = Field(default=None, max_length=2000)
    status: ApplianceStatus | None = None

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name cannot be blank.")
        return cleaned

    @field_validator("brand", "model", "serial_number", "location", "notes")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("purchase_date")
    @classmethod
    def validate_date(cls, value: date | None) -> date | None:
        return _validate_purchase_date(value)

    @model_validator(mode="after")
    def validate_payload(self) -> "ApplianceUpdate":
        provided = self.model_fields_set
        if not provided:
            raise ValueError("Provide at least one field to update.")
        if "name" in provided and self.name is None:
            raise ValueError("name cannot be null.")
        if "category" in provided and self.category is None:
            raise ValueError("category cannot be null.")
        return self


class ApplianceResponse(BaseModel):
    id: str
    name: str
    category: ApplianceCategory
    brand: str | None = None
    model: str | None = None
    serial_number: str | None = None
    location: str | None = None
    purchase_date: date | None = None
    notes: str | None = None
    status: ApplianceStatus
    created_at: UTCDateTime
    updated_at: UTCDateTime


class ApplianceDeleteResponse(BaseModel):
    id: str
    status: ApplianceStatus
