"""Maintenance task request/response schemas and enums.

`due_date` is a **date** (stored as UTC midnight) while `completed_at` and the
record timestamps are UTC datetimes. Due indicators are computed server-side.
"""

from datetime import date, datetime, timezone
from enum import Enum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.schemas.appliances import ApplianceCategory
from app.schemas.common import UTCDateTime


class MaintenanceStatus(str, Enum):
    PENDING = "pending"
    COMPLETED = "completed"
    SKIPPED = "skipped"


class Recurrence(str, Enum):
    NONE = "none"
    MONTHLY = "monthly"
    QUARTERLY = "quarterly"
    SEMI_ANNUAL = "semi_annual"
    ANNUAL = "annual"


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


class MaintenanceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appliance_id: str | None = None
    title: str = Field(min_length=1, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    category: ApplianceCategory | None = None
    due_date: date
    recurrence: Recurrence = Recurrence.NONE

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title cannot be blank.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("appliance_id")
    @classmethod
    def clean_appliance_id(cls, value: str | None) -> str | None:
        return _clean_appliance_id(value)


class MaintenanceUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appliance_id: str | None = None
    title: str | None = Field(default=None, max_length=120)
    description: str | None = Field(default=None, max_length=2000)
    category: ApplianceCategory | None = None
    due_date: date | None = None
    recurrence: Recurrence | None = None
    status: MaintenanceStatus | None = None

    @field_validator("title")
    @classmethod
    def validate_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Title cannot be blank.")
        return cleaned

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("appliance_id")
    @classmethod
    def clean_appliance_id(cls, value: str | None) -> str | None:
        return _clean_appliance_id(value)

    @model_validator(mode="after")
    def validate_payload(self) -> "MaintenanceUpdate":
        provided = self.model_fields_set
        if not provided:
            raise ValueError("Provide at least one field to update.")
        for field in ("title", "due_date", "recurrence", "status"):
            if field in provided and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class MaintenanceResponse(BaseModel):
    id: str
    appliance_id: str | None = None
    title: str
    description: str | None = None
    category: ApplianceCategory | None = None
    due_date: date
    recurrence: Recurrence
    status: MaintenanceStatus
    completed_at: UTCDateTime | None = None
    # Server-computed in-app indicators (no push/email delivery is claimed).
    is_overdue: bool
    is_upcoming: bool
    days_until_due: int
    created_at: UTCDateTime
    updated_at: UTCDateTime


class MaintenanceSnoozeRequest(BaseModel):
    """Snooze/reschedule a task; defaults to 7 days from today."""

    model_config = ConfigDict(extra="forbid")

    due_date: date | None = None


class MaintenanceTemplateResponse(BaseModel):
    id: str
    category: ApplianceCategory
    title: str
    description: str
    recurrence: Recurrence
    default_offset_days: int


class MaintenanceTemplateListResponse(BaseModel):
    items: list[MaintenanceTemplateResponse]


def today_utc() -> date:
    return datetime.now(timezone.utc).date()
