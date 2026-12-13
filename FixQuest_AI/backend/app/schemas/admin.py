"""Admin request/response schemas (minimal data exposure)."""

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator, model_validator

from app.schemas.appliances import ApplianceCategory
from app.schemas.common import UTCDateTime


class AdminUserResponse(BaseModel):
    """Minimal admin view of a user. Never includes password hashes."""

    id: str
    email: str
    full_name: str
    role: str
    is_active: bool
    created_at: UTCDateTime
    updated_at: UTCDateTime


class AdminUserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "admin"] | None = None
    is_active: StrictBool | None = None

    @model_validator(mode="after")
    def require_change(self) -> "AdminUserUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide role or is_active.")
        for field in ("role", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class AdminStatsResponse(BaseModel):
    """Bounded dashboard aggregates (counts only)."""

    users_total: int
    users_active: int
    admins_total: int
    admins_active: int
    appliances_total: int
    appliances_active: int
    diagnoses_total: int
    maintenance_tasks_total: int
    warranties_total: int
    technicians_total: int
    technicians_active: int
    technicians_demo: int
    feedback_total: int
    feedback_pending: int
    feedback_approved: int
    feedback_rejected: int
    audit_logs_total: int


class FeedbackReviewRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class AdminFeedbackResponse(BaseModel):
    id: str
    diagnosis_id: str
    owner_id: str
    helpful: bool
    corrected_category: ApplianceCategory | None = None
    note: str | None = None
    review_status: str
    reviewed_by: str | None = None
    reviewed_at: UTCDateTime | None = None
    review_note: str | None = None
    created_at: UTCDateTime


class AuditLogResponse(BaseModel):
    id: str
    actor_id: str | None = None
    actor_role: str | None = None
    action: str
    target_collection: str | None = None
    target_id: str | None = None
    metadata: dict[str, Any] | None = None
    created_at: UTCDateTime
