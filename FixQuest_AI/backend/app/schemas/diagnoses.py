"""Diagnosis request, history, and feedback schemas."""

from pydantic import BaseModel, ConfigDict, Field, StrictBool, field_validator

from app.ai.schema import AIAdvice, Urgency
from app.schemas.appliances import ApplianceCategory
from app.schemas.common import UTCDateTime

MAX_SYMPTOMS_LENGTH = 2000
INPUT_SUMMARY_LENGTH = 300


class DiagnosisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    appliance_id: str | None = None
    category: ApplianceCategory | None = None
    symptoms: str = Field(min_length=1, max_length=MAX_SYMPTOMS_LENGTH)

    @field_validator("symptoms")
    @classmethod
    def validate_symptoms(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Symptoms cannot be blank.")
        return cleaned


class ApplianceSnapshot(BaseModel):
    name: str
    category: ApplianceCategory
    brand: str | None = None
    model: str | None = None


class DiagnosisResponse(BaseModel):
    id: str
    appliance_id: str | None = None
    appliance_snapshot: ApplianceSnapshot | None = None
    symptoms: str
    input_summary: str
    ai_response: AIAdvice
    urgency: Urgency
    safety_screened: bool
    safety_flags: list[str]
    ai_generated: bool
    provider: str
    model: str
    schema_version: str
    prompt_version: str
    status: str
    created_at: UTCDateTime


class DiagnosisFeedbackRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    helpful: StrictBool
    corrected_category: ApplianceCategory | None = None
    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DiagnosisFeedbackResponse(BaseModel):
    id: str
    diagnosis_id: str
    helpful: bool
    corrected_category: ApplianceCategory | None = None
    note: str | None = None
    created_at: UTCDateTime
