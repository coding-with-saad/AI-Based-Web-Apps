"""Technician directory schemas.

This is an **informational directory only**: no booking, availability, pricing,
ratings, or certification claims are modeled. `verification_status` is an
admin-recorded directory state (default `unverified`), not a credential check.
Demo entries are marked by the server and carry a derived fictional notice.
"""

from enum import Enum

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

from app.schemas.appliances import ApplianceCategory
from app.schemas.common import UTCDateTime


class VerificationStatus(str, Enum):
    UNVERIFIED = "unverified"
    PENDING = "pending"
    VERIFIED = "verified"


DEMO_NOTICE = (
    "Fictional demo listing. Not a real provider; no certification, availability, "
    "or pricing is claimed."
)


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _dedupe_categories(values: list[ApplianceCategory]) -> list[ApplianceCategory]:
    return list(dict.fromkeys(values))


class TechnicianCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=120)
    business_name: str | None = Field(default=None, max_length=120)
    service_categories: list[ApplianceCategory] = Field(min_length=1)
    service_area: str = Field(min_length=1, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=40)
    contact_email: EmailStr | None = None
    description: str | None = Field(default=None, max_length=2000)
    verification_status: VerificationStatus = VerificationStatus.UNVERIFIED

    @field_validator("name", "service_area")
    @classmethod
    def validate_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @field_validator("business_name", "contact_phone", "description")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("service_categories")
    @classmethod
    def dedupe_categories(
        cls, value: list[ApplianceCategory]
    ) -> list[ApplianceCategory]:
        return _dedupe_categories(value)


class TechnicianUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, max_length=120)
    business_name: str | None = Field(default=None, max_length=120)
    service_categories: list[ApplianceCategory] | None = None
    service_area: str | None = Field(default=None, max_length=120)
    contact_phone: str | None = Field(default=None, max_length=40)
    contact_email: EmailStr | None = None
    description: str | None = Field(default=None, max_length=2000)
    verification_status: VerificationStatus | None = None
    is_active: bool | None = None

    @field_validator("name", "service_area")
    @classmethod
    def validate_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @field_validator("business_name", "contact_phone", "description")
    @classmethod
    def clean_optional(cls, value: str | None) -> str | None:
        return _clean_optional_text(value)

    @field_validator("service_categories")
    @classmethod
    def dedupe_categories(
        cls, value: list[ApplianceCategory] | None
    ) -> list[ApplianceCategory] | None:
        if value is None:
            return None
        if not value:
            raise ValueError("service_categories cannot be empty.")
        return _dedupe_categories(value)

    @model_validator(mode="after")
    def validate_payload(self) -> "TechnicianUpdate":
        provided = self.model_fields_set
        if not provided:
            raise ValueError("Provide at least one field to update.")
        for field in (
            "name",
            "service_categories",
            "service_area",
            "verification_status",
            "is_active",
        ):
            if field in provided and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class TechnicianResponse(BaseModel):
    id: str
    name: str
    business_name: str | None = None
    service_categories: list[ApplianceCategory]
    service_area: str
    contact_phone: str | None = None
    contact_email: str | None = None
    description: str | None = None
    verification_status: VerificationStatus
    verified_at: UTCDateTime | None = None
    is_active: bool
    is_demo: bool
    demo_notice: str | None = None
    archived_at: UTCDateTime | None = None
    created_at: UTCDateTime
    updated_at: UTCDateTime
